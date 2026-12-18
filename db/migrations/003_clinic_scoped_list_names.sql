-- Patient groups and appointment categories may have the same name in different clinics.
-- Existing rows and IDs are retained. Shared appointment categories remain unique by name.
ALTER TABLE patient_groups DROP CONSTRAINT IF EXISTS patient_groups_name_unique;
ALTER TABLE appointment_categories DROP CONSTRAINT IF EXISTS appointment_categories_name_unique;
CREATE UNIQUE INDEX IF NOT EXISTS patient_groups_clinic_name_idx ON patient_groups (clinic_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS appointment_categories_clinic_name_idx ON appointment_categories (clinic_id, name) WHERE clinic_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS appointment_categories_shared_name_idx ON appointment_categories (name) WHERE clinic_id IS NULL;
