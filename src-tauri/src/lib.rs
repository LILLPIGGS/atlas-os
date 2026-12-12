mod account;
mod channel;
mod commands;
mod db;
mod instance;
#[cfg(feature = "devcenter")]
mod devcenter;
mod security;

use db::{db_path, open_db, DbState};
use std::sync::Mutex;
use tauri::Manager;

/// Lista de comandos IPC. A build oficial registra exatamente os comandos passados; a build do
/// canal Test (`--features devcenter`) acrescenta os comandos do Developer Center — eles não
/// existem no binário do Atlas Stable.
#[cfg(not(feature = "devcenter"))]
macro_rules! atlas_handler {
    ($($cmds:tt)*) => {
        tauri::generate_handler![$($cmds)*]
    };
}

#[cfg(feature = "devcenter")]
macro_rules! atlas_handler {
    // A lista oficial termina com vírgula; os comandos do Developer Center vêm depois.
    ($($cmds:tt)*) => {
        tauri::generate_handler![
            $($cmds)*
            devcenter::dev_dashboard,
            devcenter::dev_mark_ready,
            devcenter::logs::dev_log_append,
            devcenter::logs::dev_logs_query,
            devcenter::logs::dev_logs_categories,
            devcenter::logs::dev_logs_clear,
            devcenter::logs::dev_logs_export,
            devcenter::bugs::dev_bug_list,
            devcenter::bugs::dev_bug_get,
            devcenter::bugs::dev_bug_save,
            devcenter::bugs::dev_bug_delete,
            devcenter::bugs::dev_bug_attach_file,
            devcenter::bugs::dev_bug_attachment_remove,
            devcenter::bugs::dev_bug_attachments_dir,
            devcenter::bugs::dev_bug_link_logs,
            devcenter::bugs::dev_bug_unlink_log,
            devcenter::flags::dev_flags_get,
            devcenter::flags::dev_flag_set,
            devcenter::flags::dev_flags_reset,
            devcenter::flags::dev_flag_changes,
            devcenter::dbinspect::dev_db_overview,
            devcenter::dbinspect::dev_db_check,
            devcenter::dbinspect::dev_db_preview,
            devcenter::dbinspect::dev_db_backup_create,
            devcenter::dbinspect::dev_db_backups_list,
            devcenter::dbinspect::dev_db_restore_schedule,
            devcenter::dbinspect::dev_db_restore_cancel,
            devcenter::testdata::dev_testdata_generate,
            devcenter::testdata::dev_testdata_batches,
            devcenter::testdata::dev_testdata_remove,
            devcenter::perf::dev_perf_snapshot,
            devcenter::runner::dev_test_suites,
            devcenter::runner::dev_test_run,
            devcenter::runner::dev_test_runs,
            devcenter::runner::dev_test_run_get,
            devcenter::readiness::dev_readiness,
            devcenter::readiness::dev_readiness_set,
            devcenter::updater::dev_update_check,
            devcenter::updater::dev_update_builds,
            devcenter::updater::dev_update_history,
            devcenter::updater::dev_update_install,
        ]
    };
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(feature = "devcenter")]
    devcenter::mark_process_start();
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // 0.5.3: binário e configuração precisam combinar (o canal Test nunca abre os
            // dados do Stable, e a build oficial nunca assume o identificador do Test).
            channel::validate_identity(&app.config().identifier, channel::is_test_channel())?;
            // ATL-056/066: uma janela por canal (antes de tocar no registro de perfis ou no banco).
            let data_root = app.path().app_data_dir().map_err(|e| e.to_string())?;
            match instance::acquire(&data_root, std::time::Duration::from_secs(8)) {
                Ok(lock) => {
                    app.manage(lock);
                }
                Err(instance::LockError::Busy) => {
                    use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
                    let _ = app
                        .dialog()
                        .message(instance::BUSY_MESSAGE)
                        .title("Atlas")
                        .kind(MessageDialogKind::Info)
                        .blocking_show();
                    std::process::exit(0);
                }
                Err(instance::LockError::Io(e)) => {
                    eprintln!("Atlas: trava de instância indisponível ({e}); seguindo sem ela.");
                }
            }
            // 0.6.0: escolhe o perfil (local ou conta) desta execução antes de abrir o banco.
            account::commands::init(app.handle())?;
            #[cfg(feature = "devcenter")]
            devcenter::before_academic_db_open(app.handle())?;
            let path = db_path(app.handle())?;
            let conn = open_db(&path)?;
            // Migra chaves em texto puro (0.5.0) para cofre do SO / fallback cifrado
            let _ = security::secrets::migrate_plaintext_from_db(app.handle(), &conn);
            // ATL-007: jobs de PDF interrompidos (app fechado/crash) não ficam presos em "processing"
            let _ = commands::recover_interrupted_jobs(&conn);
            app.manage(DbState(Mutex::new(conn)));
            #[cfg(feature = "devcenter")]
            devcenter::init(app.handle())?;
            Ok(())
        })
        .invoke_handler(atlas_handler!(
            // academic
            commands::list_courses,
            commands::create_course,
            commands::update_course,
            commands::delete_course,
            commands::archive_course,
            commands::list_semesters,
            commands::create_semester,
            commands::archive_semester,
            commands::list_subjects,
            commands::get_subject,
            commands::create_subject,
            commands::update_subject,
            commands::delete_subject,
            commands::list_units,
            commands::get_unit,
            commands::create_unit,
            commands::update_unit,
            commands::delete_unit,
            commands::list_contents,
            commands::get_content,
            commands::create_content,
            commands::update_content,
            commands::save_content_notes,
            commands::update_content_priority,
            commands::update_content_mastery,
            commands::delete_content,
            commands::reorder_contents,
            commands::list_trash,
            commands::restore_trash_item,
            commands::purge_trash_item,
            commands::list_assessments,
            commands::create_assessment,
            commands::update_assessment,
            commands::delete_assessment,
            commands::search_global,
            // dashboard
            commands::get_dashboard,
            commands::update_dashboard_widgets,
            commands::list_dashboard_items,
            commands::save_dashboard_layout,
            commands::add_dashboard_item,
            commands::remove_dashboard_item,
            commands::reset_dashboard_layout,
            commands::list_custom_widgets,
            commands::create_custom_widget,
            commands::update_custom_widget,
            commands::delete_custom_widget,
            // exercises
            commands::list_exercises,
            commands::get_exercise,
            commands::create_exercise,
            commands::update_exercise,
            commands::delete_exercise,
            commands::delete_exercises_bulk,
            commands::delete_exercises_by_subject,
            commands::delete_exercises_by_content,
            commands::record_attempt,
            commands::list_attempts,
            commands::list_incorrect_attempts,
            commands::create_exercise_session,
            // planning
            commands::list_tasks,
            commands::create_task,
            commands::update_task,
            commands::delete_task,
            commands::list_goals,
            commands::create_goal,
            commands::update_goal,
            commands::delete_goal,
            commands::list_study_plans,
            commands::create_study_plan,
            commands::archive_study_plan,
            commands::delete_study_plan,
            commands::list_study_plan_items,
            commands::update_study_plan_item_status,
            commands::redistribute_study_plan,
            // flashcards
            commands::list_flashcard_decks,
            commands::create_flashcard_deck,
            commands::delete_flashcard_deck,
            commands::list_flashcards,
            commands::create_flashcard,
            commands::update_flashcard,
            commands::delete_flashcard,
            commands::duplicate_flashcard,
            commands::get_due_flashcards,
            commands::review_flashcard,
            commands::import_flashcards_bulk,
            // stats / updates
            commands::get_stats,
            commands::get_app_version,
            commands::start_study_session,
            commands::record_session_answer,
            commands::finish_study_session,
            commands::get_study_session_summary,
            commands::get_study_session,
            commands::link_materials,
            commands::unlink_material,
            commands::list_related_materials,
            commands::get_content_neighbors,
            commands::get_content_performance,
            commands::list_exercise_contents,
            commands::log_update_check,
            commands::list_update_history,
            // backup / AI
            commands::export_json,
            commands::export_csv,
            commands::export_markdown_notes,
            commands::create_backup,
            commands::get_data_path,
            commands::import_atlas_payload,
            commands::save_text_file_as,
            // phase 40 — active learning
            commands::list_study_doubts,
            commands::create_study_doubt,
            commands::update_study_doubt,
            commands::delete_study_doubt,
            commands::mark_content_started,
            commands::list_library_items,
            commands::create_library_item,
            commands::update_library_item,
            commands::delete_library_item,
            commands::import_library_pdf,
            commands::read_library_file,
            commands::list_mind_maps,
            commands::create_mind_map,
            commands::update_mind_map,
            commands::delete_mind_map,
            commands::list_saved_graphs,
            commands::create_saved_graph,
            commands::update_saved_graph,
            commands::delete_saved_graph,
            commands::list_error_entries,
            commands::create_error_entry,
            commands::update_error_entry,
            commands::list_simulado_runs,
            commands::save_simulado_run,
            commands::list_grades,
            commands::create_grade,
            commands::update_grade,
            commands::delete_grade,
            // settings
            commands::get_setting,
            commands::set_setting,
            commands::list_settings,
            // ai 0.5.0
            commands::list_ai_conversations,
            commands::create_ai_conversation,
            commands::update_ai_conversation,
            commands::delete_ai_conversation,
            commands::list_ai_messages,
            commands::append_ai_message,
            commands::log_ai_error,
            commands::list_ai_errors,
            commands::get_diagnostics,
            commands::get_academic_integrity_report,
            // secrets / AI providers 0.5.0.1
            commands::set_ai_api_key,
            commands::clear_ai_api_key,
            commands::ai_api_key_status,
            commands::openai_chat_stream,
            commands::anthropic_chat_stream,
            // documents 0.5.1
            commands::upsert_document_page,
            commands::replace_document_segments,
            commands::upsert_document_job,
            commands::get_document_job,
            commands::clear_document_index,
            commands::search_document_segments,
            commands::list_document_status,
            // knowledge 0.5.2
            commands::replace_knowledge_vectors,
            commands::search_knowledge_vectors,
            commands::clear_knowledge_vectors_for_library,
            // pdf host extract 0.5.2.2
            commands::extract_library_pdf_text,
            commands::process_library_pdf_host,
            // canal (0.5.3)
            channel::get_channel_info,
            // contas (0.6.0)
            account::commands::account_status,
            account::commands::account_refresh,
            account::commands::account_check_connection,
            account::commands::account_sign_up,
            account::commands::account_sign_in,
            account::commands::account_resend_confirmation,
            account::commands::account_confirm_email,
            account::commands::account_request_password_reset,
            account::commands::account_verify_recovery,
            account::commands::account_complete_password_reset,
            account::commands::account_sign_out,
            account::commands::account_update_name,
            account::commands::account_change_password,
            account::commands::account_delete,
            account::commands::account_erase_deleted,
            account::commands::account_finish_welcome,
            account::commands::account_save_config,
            account::commands::account_clear_config,
            account::commands::account_local_data,
            account::commands::account_migrate_local,
        ))
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Atlas");
}
