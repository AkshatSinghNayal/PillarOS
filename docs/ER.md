# Relational model

```mermaid
erDiagram
 users ||--o{ refresh_tokens : owns
 users ||--o{ pillars : owns
 pillars ||--o{ roadmaps : contains
 roadmaps ||--o{ roadmap_weeks : contains
 roadmap_weeks ||--o{ roadmap_days : contains
 roadmap_days ||--o{ topics : contains
 topics ||--o{ resources : links
 roadmap_weeks ||--o{ assessments : assesses
 assessments ||--o{ assessment_questions : contains
 assessments ||--o{ assessment_attempts : records
 assessment_attempts ||--o{ assessment_answers : snapshots
 assessments ||--o{ practical_tasks : contains
 assessment_attempts ||--o{ practical_attempts : records
 users ||--o{ study_sessions : schedules
 study_sessions ||--o{ session_topics : links
 topics ||--o{ session_topics : studied
 study_sessions ||--o{ focus_intervals : records
 users ||--o{ daily_plans : plans
 users ||--o{ notes : writes
 users ||--o{ revision_items : reviews
 revision_items ||--o{ revision_events : records
 users ||--o{ import_batches : imports
```
Preferences live in bounded JSON on users, topic/resource progress on their owned rows. All content tables carry owner IDs for uniform authorization. Constraints and foreign keys enforce stable IDs and relational integrity.
