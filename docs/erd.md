# Modèle Entité-Association (ERD) — Guichet Académique

```mermaid
erDiagram
    entities ||--o{ programs : "contient"
    entities ||--o{ users : "rattache"
    entities ||--o{ student_registry : "inscrit"
    programs ||--o{ student_registry : "inscrit"
    student_registry ||--o| users : "active_compte"
    entities ||--o{ request_types : "cible_par_defaut"

    users ||--o{ requests : "soumet (student)"
    users ||--o{ requests : "traite (assignee)"
    entities ||--o{ requests : "departement_origine"
    entities ||--o{ requests : "service_courant"
    request_types ||--o{ requests : "typage"

    requests ||--o{ request_attachments : "pieces_jointes"
    requests ||--o{ request_events : "historique_audit"
    requests ||--o{ request_transfers : "transferts"
    requests ||--o{ request_comments : "fil_interne"
    requests ||--o{ student_messages : "echanges_etudiant"
    requests ||--o{ verification_requests : "demandes_verification"

    conversations ||--o{ conversation_participants : "participants"
    conversations ||--o{ messages : "messages"
    users ||--o{ notifications : "notifie"
```
