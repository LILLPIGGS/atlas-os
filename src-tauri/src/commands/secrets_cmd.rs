use crate::security::secrets::{self, ANTHROPIC_ACCOUNT, OPENAI_ACCOUNT};
use crate::security::redact_for_log;
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tauri::AppHandle;

fn account_for(provider: &str) -> Result<&'static str, String> {
    match provider {
        "openai" => Ok(OPENAI_ACCOUNT),
        "anthropic" => Ok(ANTHROPIC_ACCOUNT),
        _ => Err("Provedor inválido (use openai ou anthropic).".into()),
    }
}

#[tauri::command]
pub fn set_ai_api_key(app: AppHandle, provider: String, value: String) -> Result<(), String> {
    let account = account_for(&provider)?;
    // Nunca logar value
    secrets::set_secret(&app, account, value.trim())
}

#[tauri::command]
pub fn clear_ai_api_key(app: AppHandle, provider: String) -> Result<(), String> {
    let account = account_for(&provider)?;
    secrets::set_secret(&app, account, "")
}

#[tauri::command]
pub fn ai_api_key_status(app: AppHandle) -> Result<Value, String> {
    Ok(json!({
        "openaiConfigured": secrets::has_secret(&app, OPENAI_ACCOUNT),
        "anthropicConfigured": secrets::has_secret(&app, ANTHROPIC_ACCOUNT),
        "storage": "os-keyring-or-encrypted-fallback",
    }))
}

const OPENAI_URL: &str = "https://api.openai.com/v1/chat/completions";
const ANTHROPIC_URL: &str = "https://api.anthropic.com/v1/messages";

fn map_http_err(status: reqwest::StatusCode, body: &str) -> String {
    let safe = redact_for_log(body, 2000);
    match status.as_u16() {
        401 | 403 => "Credencial inválida ou revogada. Remova a chave e configure outra.".into(),
        429 => "Limite de utilização ou ausência de créditos na API.".into(),
        404 | 400 if safe.to_ascii_lowercase().contains("model") => {
            "Modelo indisponível ou inválido.".into()
        }
        _ => format!("Erro HTTP {}: {}", status.as_u16(), safe.chars().take(200).collect::<String>()),
    }
}

#[tauri::command]
pub async fn openai_chat_stream(
    app: AppHandle,
    model: String,
    messages: Value,
    on_chunk: Channel<String>,
) -> Result<String, String> {
    let api_key = secrets::get_secret(&app, OPENAI_ACCOUNT)?
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            "Chave OpenAI não configurada. Informe em Configurações → Diagnóstico / IA.".to_string()
        })?;

    let client = reqwest::Client::new();
    let res = client
        .post(OPENAI_URL)
        .bearer_auth(&api_key)
        .json(&json!({
            "model": model,
            "messages": messages,
            "stream": true,
        }))
        .send()
        .await
        .map_err(|e| redact_for_log(&e.to_string(), 800))?;

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(map_http_err(status, &body));
    }

    use futures_util::StreamExt;
    let mut stream = res.bytes_stream();
    let mut full = String::new();
    let mut buffer = String::new();
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| redact_for_log(&e.to_string(), 800))?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer = buffer[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if data == "[DONE]" || data.is_empty() {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if let Some(token) = v
                    .pointer("/choices/0/delta/content")
                    .and_then(|t| t.as_str())
                {
                    if !token.is_empty() {
                        full.push_str(token);
                        let _ = on_chunk.send(token.to_string());
                    }
                }
            }
        }
    }
    Ok(full)
}

#[tauri::command]
pub async fn anthropic_chat_stream(
    app: AppHandle,
    model: String,
    system: Option<String>,
    messages: Value,
    on_chunk: Channel<String>,
) -> Result<String, String> {
    let api_key = secrets::get_secret(&app, ANTHROPIC_ACCOUNT)?
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            "Chave Anthropic não configurada. Informe em Configurações → Diagnóstico / IA."
                .to_string()
        })?;

    let client = reqwest::Client::new();
    let res = client
        .post(ANTHROPIC_URL)
        .header("x-api-key", &api_key)
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json")
        .json(&json!({
            "model": model,
            "max_tokens": 2048,
            "system": system,
            "messages": messages,
            "stream": true,
        }))
        .send()
        .await
        .map_err(|e| redact_for_log(&e.to_string(), 800))?;

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(map_http_err(status, &body));
    }

    use futures_util::StreamExt;
    let mut stream = res.bytes_stream();
    let mut full = String::new();
    let mut buffer = String::new();
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| redact_for_log(&e.to_string(), 800))?;
        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer = buffer[pos + 1..].to_string();
            if !line.starts_with("data:") {
                continue;
            }
            let data = line[5..].trim();
            if data.is_empty() {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if v.get("type").and_then(|t| t.as_str()) == Some("content_block_delta") {
                    if let Some(token) = v.pointer("/delta/text").and_then(|t| t.as_str()) {
                        if !token.is_empty() {
                            full.push_str(token);
                            let _ = on_chunk.send(token.to_string());
                        }
                    }
                }
            }
        }
    }
    Ok(full)
}
