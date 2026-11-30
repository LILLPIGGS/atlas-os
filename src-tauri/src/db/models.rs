use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Course {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub kind: String,
    pub archived: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Semester {
    pub id: String,
    pub course_id: String,
    pub name: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub archived: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subject {
    pub id: String,
    pub course_id: String,
    pub semester_id: Option<String>,
    pub name: String,
    pub code: Option<String>,
    pub professor: Option<String>,
    pub syllabus: Option<String>,
    pub color: Option<String>,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    pub id: String,
    pub subject_id: String,
    pub name: String,
    pub description: Option<String>,
    pub objectives_md: Option<String>,
    pub position: i64,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Content {
    pub id: String,
    pub subject_id: String,
    pub unit_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub difficulty: i64,
    pub priority: i64,
    pub position: i64,
    pub mastery: String,
    pub confidence: Option<i64>,
    pub notes_md: Option<String>,
    pub summary_md: Option<String>,
    pub formulas_md: Option<String>,
    pub examples_md: Option<String>,
    pub notes_ai_md: Option<String>,
    pub summary_ai_md: Option<String>,
    pub formulas_ai_md: Option<String>,
    pub examples_ai_md: Option<String>,
    pub last_reviewed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Assessment {
    pub id: String,
    pub subject_id: String,
    pub title: String,
    pub kind: String,
    pub due_date: Option<String>,
    pub weight: f64,
    pub max_score: f64,
    pub score: Option<f64>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Exercise {
    pub id: String,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub title: String,
    pub stem_md: String,
    pub kind: String,
    pub options_json: Option<String>,
    pub answer_md: Option<String>,
    pub solution_md: Option<String>,
    pub difficulty: i64,
    pub tags: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseAttempt {
    pub id: String,
    pub exercise_id: String,
    pub answer_given: Option<String>,
    pub is_correct: Option<bool>,
    pub time_spent_sec: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub due_date: Option<String>,
    pub priority: i64,
    pub status: String,
    pub subject_id: Option<String>,
    pub content_id: Option<String>,
    pub assessment_id: Option<String>,
    pub position: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Goal {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub target_date: Option<String>,
    pub status: String,
    pub progress: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyPlan {
    pub id: String,
    pub title: String,
    pub target_date: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
    #[serde(default)]
    pub archived: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudyPlanItem {
    pub id: String,
    pub plan_id: String,
    pub content_id: String,
    pub scheduled_date: Option<String>,
    pub status: String,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityItem {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub entity_type: Option<String>,
    pub entity_id: Option<String>,
    pub meta_json: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardWidget {
    pub id: String,
    pub widget_key: String,
    pub enabled: bool,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardData {
    pub upcoming_assessments: Vec<AssessmentWithSubject>,
    pub active_subjects: Vec<Subject>,
    pub pending_contents: Vec<Content>,
    pub recommended_reviews: Vec<Content>,
    pub recent_attempts: Vec<AttemptSummary>,
    pub goals: Vec<Goal>,
    pub subject_progress: Vec<SubjectProgress>,
    pub continue_study: Option<Content>,
    pub recent_activity: Vec<ActivityItem>,
    pub widgets: Vec<DashboardWidget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssessmentWithSubject {
    #[serde(flatten)]
    pub assessment: Assessment,
    pub subject_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubjectProgress {
    pub subject_id: String,
    pub subject_name: String,
    pub total: i64,
    pub mastered: i64,
    pub understood: i64,
    pub studying: i64,
    pub needs_review: i64,
    pub not_started: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttemptSummary {
    pub id: String,
    pub exercise_title: String,
    pub is_correct: Option<bool>,
    pub created_at: String,
}
