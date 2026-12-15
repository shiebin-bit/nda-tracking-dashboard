/** Stable identifiers used by restore/import validation. */
export const SQLITE_APPLICATION_ID=1313096788;
export const SQLITE_LEGACY_USER_VERSION=1;
export const SQLITE_USER_VERSION=5;
export const SQLITE_MIGRATION_V5='sqlite-v5';
export const SQLITE_MIGRATION_V4='sqlite-v4';
export const SQLITE_MIGRATION_V1='sqlite-v1';
export const SQLITE_MIGRATION_V3='sqlite-v3';
export const SQLITE_MIGRATION_V2='sqlite-v2';

/** Frozen, released v1 schema. Never edit: its exact signature gates safe migration. */
export const SQLITE_SCHEMA_V1=String.raw`
CREATE TABLE IF NOT EXISTS schema_migration(name TEXT PRIMARY KEY,applied_at TEXT NOT NULL DEFAULT(now()));
CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL DEFAULT 0,settings TEXT NOT NULL CHECK(json_valid(settings)),initialized_at TEXT NOT NULL,next_number INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS supplier(id TEXT PRIMARY KEY,supplier_code TEXT NOT NULL COLLATE NOCASE UNIQUE,company_name TEXT NOT NULL,registration_number TEXT NOT NULL DEFAULT '',address TEXT NOT NULL DEFAULT '',contact_name TEXT NOT NULL DEFAULT '',contact_designation TEXT NOT NULL DEFAULT '',contact_address TEXT NOT NULL DEFAULT '',contact_email TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT,deleted_by TEXT,CHECK((deleted_at IS NULL)=(deleted_by IS NULL)));
CREATE TABLE IF NOT EXISTS project(id TEXT PRIMARY KEY,project_code TEXT COLLATE NOCASE UNIQUE,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'active' CHECK(status IN('active','archived')),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT,deleted_by TEXT,CHECK((deleted_at IS NULL)=(deleted_by IS NULL)));
CREATE TABLE IF NOT EXISTS nda_record(id TEXT PRIMARY KEY,reference_code TEXT UNIQUE,position INTEGER NOT NULL UNIQUE,version INTEGER NOT NULL,source TEXT NOT NULL CHECK(source IN('seed','manual','excel','renewal')),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,renewed_from_id TEXT REFERENCES nda_record(id) DEFERRABLE INITIALLY DEFERRED,supplier_id TEXT REFERENCES supplier(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,fields TEXT NOT NULL CHECK(json_valid(fields)),fingerprint TEXT NOT NULL,deleted_at TEXT,deleted_by TEXT,CHECK((deleted_at IS NULL)=(deleted_by IS NULL)));
CREATE TABLE IF NOT EXISTS history_event(id TEXT PRIMARY KEY,position INTEGER NOT NULL UNIQUE,nda_id TEXT REFERENCES nda_record(id) DEFERRABLE INITIALLY DEFERRED,type TEXT NOT NULL,timestamp TEXT NOT NULL,actor TEXT NOT NULL,summary TEXT NOT NULL,changes TEXT NOT NULL CHECK(json_valid(changes)));
CREATE TABLE IF NOT EXISTS restore_archive(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,restored_revision INTEGER NOT NULL,preimage TEXT NOT NULL CHECK(json_valid(preimage)));
CREATE TABLE IF NOT EXISTS email_job(id TEXT PRIMARY KEY,local_date TEXT NOT NULL UNIQUE,status TEXT NOT NULL CHECK(status IN('sending','submitted','failed','unknown','skipped')),delivery_id TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS email_delivery(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN('test','scheduled')),local_date TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('sending','submitted','failed','unknown','skipped')),recipient_email TEXT NOT NULL,cc_email TEXT NOT NULL,cc_emails TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(cc_emails)),sender_email TEXT NOT NULL,subject TEXT NOT NULL,html_content TEXT NOT NULL,record_count INTEGER NOT NULL CHECK(record_count>=0),created_at TEXT NOT NULL,updated_at TEXT NOT NULL,message_id TEXT,error TEXT,attempts INTEGER NOT NULL CHECK(attempts>=0));
CREATE TABLE IF NOT EXISTS email_request(request_id TEXT PRIMARY KEY,action TEXT NOT NULL CHECK(action IN('test','retry')),delivery_id TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS template_family(id TEXT PRIMARY KEY,family_key TEXT NOT NULL UNIQUE,name TEXT NOT NULL,document_type TEXT NOT NULL CHECK(document_type IN('nda','eoi')),template_format TEXT NOT NULL CHECK(template_format IN('docx','pdf')),active INTEGER NOT NULL DEFAULT 1,published_template_id TEXT,created_at TEXT NOT NULL DEFAULT(now()),updated_at TEXT NOT NULL DEFAULT(now()),FOREIGN KEY(published_template_id) REFERENCES contract_template(id) DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE IF NOT EXISTS contract_template(id TEXT PRIMARY KEY,template_key TEXT NOT NULL,template_version TEXT NOT NULL,name TEXT NOT NULL,file_name TEXT NOT NULL,mime_type TEXT NOT NULL DEFAULT 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',content BLOB NOT NULL CHECK(length(content)<=20971520),checksum TEXT NOT NULL,tags TEXT NOT NULL CHECK(json_valid(tags)),active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT(now()),family_id TEXT REFERENCES template_family(id),document_type TEXT NOT NULL DEFAULT 'nda' CHECK(document_type IN('nda','eoi')),template_format TEXT NOT NULL DEFAULT 'docx' CHECK(template_format IN('docx','pdf')),field_schema TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(field_schema)),editor_snapshot TEXT CHECK(editor_snapshot IS NULL OR json_valid(editor_snapshot)),UNIQUE(template_key,template_version));
CREATE TABLE IF NOT EXISTS template_draft(id TEXT PRIMARY KEY,family_id TEXT NOT NULL UNIQUE REFERENCES template_family(id),version INTEGER NOT NULL DEFAULT 1,name TEXT NOT NULL,file_name TEXT NOT NULL,source_content BLOB NOT NULL CHECK(length(source_content)<=20971520),source_checksum TEXT NOT NULL,editor_snapshot TEXT NOT NULL CHECK(json_valid(editor_snapshot)),preview_version INTEGER,preview_checksum TEXT,created_at TEXT NOT NULL DEFAULT(now()),updated_at TEXT NOT NULL DEFAULT(now()));
CREATE TABLE IF NOT EXISTS contract(id TEXT PRIMARY KEY,reference_code TEXT UNIQUE,version INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','signed')),"values" TEXT NOT NULL CHECK(json_valid("values")),linked_nda_id TEXT REFERENCES nda_record(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,linked_nda_historical_id TEXT,signed_version_id TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,signed_at TEXT,deleted_at TEXT,deleted_by TEXT,current_signed_file_id TEXT,supplier_id TEXT REFERENCES supplier(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,project_id TEXT REFERENCES project(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,document_type TEXT NOT NULL DEFAULT 'nda' CHECK(document_type IN('nda','eoi')),template_family_id TEXT REFERENCES template_family(id),custom_values TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(custom_values)),CHECK((deleted_at IS NULL)=(deleted_by IS NULL)),CHECK((status='draft' AND signed_version_id IS NULL AND signed_at IS NULL) OR (status='signed' AND signed_version_id IS NOT NULL AND signed_at IS NOT NULL)),FOREIGN KEY(signed_version_id) REFERENCES contract_version(id) DEFERRABLE INITIALLY DEFERRED,FOREIGN KEY(id,current_signed_file_id) REFERENCES contract_signed_file(contract_id,id) DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE IF NOT EXISTS contract_activity(id TEXT PRIMARY KEY,contract_id TEXT NOT NULL REFERENCES contract(id) ON DELETE CASCADE,type TEXT NOT NULL,actor TEXT NOT NULL,details TEXT NOT NULL CHECK(json_valid(details)),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document_job(id TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN('queued','running','complete','partial','failed')),lease_owner TEXT,lease_until TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS document_job_item(id TEXT PRIMARY KEY,job_id TEXT NOT NULL REFERENCES document_job(id) ON DELETE CASCADE,contract_id TEXT NOT NULL REFERENCES contract(id),status TEXT NOT NULL CHECK(status IN('queued','running','complete','partial','failed')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),next_attempt_at TEXT NOT NULL DEFAULT(now()),values_snapshot TEXT NOT NULL CHECK(json_valid(values_snapshot)),template_id TEXT NOT NULL,template_key TEXT NOT NULL,template_version TEXT NOT NULL,template_checksum TEXT NOT NULL,template_file_name TEXT NOT NULL,template_bytes BLOB NOT NULL CHECK(length(template_bytes)<=20971520),version_id TEXT,docx_artifact_id TEXT,pdf_artifact_id TEXT,error_code TEXT,error_message TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,template_format TEXT NOT NULL DEFAULT 'docx',field_schema TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(field_schema)),editor_snapshot TEXT CHECK(editor_snapshot IS NULL OR json_valid(editor_snapshot)),custom_values_snapshot TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(custom_values_snapshot)),supplier_id_snapshot TEXT,project_id_snapshot TEXT,template_family_id_snapshot TEXT,FOREIGN KEY(version_id) REFERENCES contract_version(id) DEFERRABLE INITIALLY DEFERRED,FOREIGN KEY(docx_artifact_id) REFERENCES document_artifact(id) DEFERRABLE INITIALLY DEFERRED,FOREIGN KEY(pdf_artifact_id) REFERENCES document_artifact(id) DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE IF NOT EXISTS document_artifact(id TEXT PRIMARY KEY,contract_id TEXT NOT NULL REFERENCES contract(id),kind TEXT NOT NULL CHECK(kind IN('docx','pdf')),file_name TEXT NOT NULL,content_type TEXT NOT NULL,content BLOB NOT NULL CHECK(length(content)<=20971520),checksum TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contract_version(id TEXT PRIMARY KEY,contract_id TEXT NOT NULL REFERENCES contract(id),ordinal INTEGER NOT NULL CHECK(ordinal>=1),template_id TEXT NOT NULL,template_key TEXT NOT NULL,template_version TEXT NOT NULL,template_checksum TEXT NOT NULL,template_bytes BLOB NOT NULL CHECK(length(template_bytes)<=20971520),values_snapshot TEXT NOT NULL CHECK(json_valid(values_snapshot)),docx_artifact_id TEXT REFERENCES document_artifact(id),pdf_artifact_id TEXT REFERENCES document_artifact(id),created_at TEXT NOT NULL,template_format TEXT NOT NULL DEFAULT 'docx',custom_values_snapshot TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(custom_values_snapshot)),supplier_id_snapshot TEXT,project_id_snapshot TEXT,template_family_id_snapshot TEXT,UNIQUE(contract_id,ordinal),UNIQUE(contract_id,id));
CREATE TABLE IF NOT EXISTS contract_signed_file(id TEXT PRIMARY KEY,contract_id TEXT NOT NULL REFERENCES contract(id),ordinal INTEGER NOT NULL CHECK(ordinal>=1),source_version_id TEXT NOT NULL,original_file_name TEXT NOT NULL,content_type TEXT NOT NULL CHECK(content_type='application/pdf'),size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 20971520),checksum TEXT NOT NULL,content BLOB NOT NULL CHECK(length(content)=size_bytes),uploaded_by TEXT NOT NULL,uploaded_at TEXT NOT NULL,UNIQUE(contract_id,ordinal),UNIQUE(contract_id,id),FOREIGN KEY(contract_id,source_version_id) REFERENCES contract_version(contract_id,id));
CREATE TABLE IF NOT EXISTS contract_request(request_id TEXT PRIMARY KEY,action TEXT NOT NULL,payload_hash TEXT NOT NULL,response_status INTEGER,response_body TEXT CHECK(response_body IS NULL OR json_valid(response_body)),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reference_counter(kind TEXT PRIMARY KEY CHECK(kind IN('agreement','document')),next_value INTEGER NOT NULL CHECK(next_value>=1));
INSERT OR IGNORE INTO workspace(id,revision,settings,initialized_at,next_number) VALUES(1,0,'{"recipientEmail":"","ccEmail":"","ccEmails":[],"senderEmail":"","sendTime":"09:00","timeZone":"Asia/Kuala_Lumpur","reminderDays":[90,60,45,30],"automaticRemindersEnabled":false}',now(),1);
INSERT OR IGNORE INTO reference_counter(kind,next_value) VALUES('agreement',1),('document',1);
CREATE UNIQUE INDEX IF NOT EXISTS contract_template_one_active_key_idx ON contract_template(template_key) WHERE active;
CREATE INDEX IF NOT EXISTS nda_record_fingerprint_idx ON nda_record(fingerprint);
CREATE INDEX IF NOT EXISTS email_delivery_created_at_idx ON email_delivery(created_at DESC);
CREATE INDEX IF NOT EXISTS document_job_item_claim_idx ON document_job_item(status,created_at,id);
CREATE INDEX IF NOT EXISTS contract_activity_contract_idx ON contract_activity(contract_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS contract_signed_file_contract_idx ON contract_signed_file(contract_id,ordinal DESC);
CREATE UNIQUE INDEX IF NOT EXISTS contract_one_draft_per_linked_nda_idx ON contract(linked_nda_historical_id) WHERE status='draft' AND linked_nda_historical_id IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS nda_reference_assign AFTER INSERT ON nda_record WHEN NEW.reference_code IS NULL BEGIN UPDATE nda_record SET reference_code='AGR-'||printf('%06d',(SELECT next_value FROM reference_counter WHERE kind='agreement')) WHERE id=NEW.id;UPDATE reference_counter SET next_value=next_value+1 WHERE kind='agreement';END;
CREATE TRIGGER IF NOT EXISTS contract_reference_assign AFTER INSERT ON contract WHEN NEW.reference_code IS NULL BEGIN UPDATE contract SET reference_code='DOC-'||printf('%06d',(SELECT next_value FROM reference_counter WHERE kind='document')) WHERE id=NEW.id;UPDATE reference_counter SET next_value=next_value+1 WHERE kind='document';END;
CREATE TRIGGER IF NOT EXISTS nda_reference_immutable BEFORE UPDATE OF reference_code ON nda_record WHEN OLD.reference_code IS NOT NULL AND NEW.reference_code IS NOT OLD.reference_code BEGIN SELECT RAISE(ABORT,'display reference is immutable');END;
CREATE TRIGGER IF NOT EXISTS contract_reference_immutable BEFORE UPDATE OF reference_code ON contract WHEN OLD.reference_code IS NOT NULL AND NEW.reference_code IS NOT OLD.reference_code BEGIN SELECT RAISE(ABORT,'display reference is immutable');END;
CREATE TRIGGER IF NOT EXISTS contract_version_immutable_update BEFORE UPDATE ON contract_version BEGIN SELECT RAISE(ABORT,'contract versions are immutable');END;
CREATE TRIGGER IF NOT EXISTS contract_version_immutable_delete BEFORE DELETE ON contract_version BEGIN SELECT RAISE(ABORT,'contract versions are immutable');END;
CREATE TRIGGER IF NOT EXISTS artifact_immutable_update BEFORE UPDATE ON document_artifact BEGIN SELECT RAISE(ABORT,'document artifacts are immutable');END;
CREATE TRIGGER IF NOT EXISTS artifact_immutable_delete BEFORE DELETE ON document_artifact BEGIN SELECT RAISE(ABORT,'document artifacts are immutable');END;
CREATE TRIGGER IF NOT EXISTS signed_immutable_update BEFORE UPDATE ON contract_signed_file BEGIN SELECT RAISE(ABORT,'signed files are immutable');END;
CREATE TRIGGER IF NOT EXISTS signed_immutable_delete BEFORE DELETE ON contract_signed_file BEGIN SELECT RAISE(ABORT,'signed files are immutable');END;
CREATE TRIGGER IF NOT EXISTS contract_relink_exact_nda AFTER INSERT ON nda_record BEGIN UPDATE contract SET linked_nda_id=NEW.id WHERE linked_nda_id IS NULL AND linked_nda_historical_id=NEW.id;END;
CREATE TRIGGER IF NOT EXISTS contract_historical_link_immutable BEFORE UPDATE OF linked_nda_historical_id ON contract WHEN OLD.linked_nda_historical_id IS NOT NULL AND NEW.linked_nda_historical_id IS NOT OLD.linked_nda_historical_id BEGIN SELECT RAISE(ABORT,'contract historical NDA link is immutable');END;
CREATE TRIGGER IF NOT EXISTS published_template_immutable BEFORE UPDATE OF id,family_id,template_key,template_version,name,file_name,mime_type,content,checksum,tags,document_type,template_format,field_schema,editor_snapshot ON contract_template BEGIN SELECT RAISE(ABORT,'published template versions are immutable');END;
INSERT OR IGNORE INTO schema_migration(name) VALUES('sqlite-v1');
`;

export const SQLITE_MIGRATION_SQL_V2=String.raw`
CREATE TABLE document_settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),filename_fields TEXT NOT NULL CHECK(json_valid(filename_fields) AND json_type(filename_fields)='array'));
INSERT INTO document_settings(id,revision,filename_fields) VALUES(1,0,'["type","supplier","project","date"]');
CREATE TRIGGER published_template_immutable_delete BEFORE DELETE ON contract_template BEGIN SELECT RAISE(ABORT,'published template versions are immutable');END;
INSERT INTO schema_migration(name) VALUES('sqlite-v2');
`;

export const SQLITE_MIGRATION_SQL_V3=String.raw`
ALTER TABLE contract ADD COLUMN pinned_template_id TEXT REFERENCES contract_template(id);
INSERT INTO schema_migration(name) VALUES('sqlite-v3');
`;

export const SQLITE_SCHEMA_V2=`${SQLITE_SCHEMA_V1}\n${SQLITE_MIGRATION_SQL_V2}`;

export const SQLITE_MIGRATION_SQL_V4=String.raw`
CREATE TABLE project_supplier(
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES supplier(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT(now()),
  PRIMARY KEY(project_id,supplier_id)
);
CREATE INDEX project_supplier_by_supplier ON project_supplier(supplier_id,project_id);
INSERT INTO schema_migration(name) VALUES('sqlite-v4');
`;

/** Final schema used only to calculate/verify the current exact schema signature. */
export const SQLITE_SCHEMA_V3=`${SQLITE_SCHEMA_V2}\n${SQLITE_MIGRATION_SQL_V3}`;
export const SQLITE_SCHEMA_V4=SQLITE_SCHEMA_V3+'\n'+SQLITE_MIGRATION_SQL_V4;
export const SQLITE_MIGRATION_SQL_V5=String.raw`
CREATE TABLE template_intelligence(
  id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
  settings TEXT NOT NULL CHECK(json_valid(settings) AND json_type(settings)='object')
);
INSERT INTO template_intelligence(id,settings) VALUES(1,'{"detect":true,"database":true,"repeats":true,"inherit":true,"memory":true,"residual":true,"protected":[],"dictionary":[]}');
INSERT INTO schema_migration(name) VALUES('sqlite-v5');
`;
export const SQLITE_SCHEMA=SQLITE_SCHEMA_V4+'\n'+SQLITE_MIGRATION_SQL_V5;
