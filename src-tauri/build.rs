fn main() {
    // Atlas 0.6.0: a configuração pública do Supabase é embutida com `option_env!` (account/config.rs).
    // Sem isto, mudar as variáveis não recompilaria o crate e a build sairia com a configuração antiga.
    for var in ["ATLAS_SUPABASE_URL", "ATLAS_SUPABASE_PUBLISHABLE_KEY", "ATLAS_SUPABASE_ANON_KEY"] {
        println!("cargo:rerun-if-env-changed={var}");
    }
    tauri_build::build()
}
