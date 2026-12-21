-- Prior actuals for pending occurrences only. The original amount and date
-- remain in estimated_amount and occurrence_date, including on existing rows.
ALTER TABLE transactions ADD COLUMN recurring_undo TEXT
  CHECK (recurring_undo IS NULL OR (json_valid(recurring_undo) AND json_type(recurring_undo) = 'array'));
