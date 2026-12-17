-- NULL preserves automatic posting for every pre-existing schedule.
ALTER TABLE recurring_schedules ADD COLUMN estimate_method TEXT
  CHECK (estimate_method IS NULL OR (type='transaction' AND estimate_method IN ('median','last','fixed')));
-- Keep provenance even when the schedule is deleted. Payment date is editable,
-- occurrence_date identifies the original slot, and imported history has no slot.
ALTER TABLE transactions ADD COLUMN schedule_id TEXT;
ALTER TABLE transactions ADD COLUMN occurrence_date TEXT;
ALTER TABLE transactions ADD COLUMN estimated_amount REAL;
CREATE UNIQUE INDEX recurring_occurrence ON transactions(schedule_id, occurrence_date)
  WHERE occurrence_date IS NOT NULL;
CREATE INDEX recurring_history ON transactions(schedule_id, status, date DESC)
  WHERE schedule_id IS NOT NULL;

-- Only the newest six posted amounts are eligible. Use a single definition
-- for both Workers, queued estimates and all subsequent projected occurrences.
CREATE VIEW recurring_estimates AS
WITH recent AS (
  SELECT schedule_id, amount,
    ROW_NUMBER() OVER (PARTITION BY schedule_id ORDER BY date DESC, rowid DESC) AS recency
  FROM transactions WHERE schedule_id IS NOT NULL AND status='posted'
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY schedule_id ORDER BY amount) AS position,
    COUNT(*) OVER (PARTITION BY schedule_id) AS n
  FROM recent WHERE recency <= 6
), stats AS (
  SELECT schedule_id, MAX(CASE WHEN recency=1 THEN amount END) AS latest,
    -- Normalize floating point noise only on derived midpoints. A lone
    -- center value and all recorded payment amounts retain their precision.
    CASE WHEN MAX(n)%2=1 THEN MAX(CASE WHEN position=(n+1)/2 THEN amount END)
      ELSE CAST(printf('%.15g', AVG(CASE WHEN position IN (n/2,n/2+1) THEN amount END)) AS REAL)
    END AS median
  FROM ranked GROUP BY schedule_id
)
SELECT s.*, COALESCE(CASE s.estimate_method WHEN 'median' THEN stats.median
    WHEN 'last' THEN stats.latest END, s.amount) AS estimate
FROM recurring_schedules s LEFT JOIN stats ON stats.schedule_id=s.id;
