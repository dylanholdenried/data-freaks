-- Drop the old auto-built 2026 write-down list.
--
-- The Write Down tab now reads the dealer's final list (inv_write_down_list), and the
-- code that filled and read these tables is gone. Dylan asked to wipe the old data for
-- every store (Linn, Centralia and Kia).
--   inv_write_down_cohort    - cars that would be 60+ days old on Dec 31 (cost - Black Book)
--   inv_write_down_bb_manual - Black Book values typed in by hand for that list

drop table public.inv_write_down_bb_manual;
drop table public.inv_write_down_cohort;
