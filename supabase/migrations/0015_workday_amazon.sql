-- Two more job sources: Workday career sites (Accenture, Carelon, Maersk...)
-- and amazon.jobs. Safe to run more than once.
alter type ats_provider add value if not exists 'workday';
alter type ats_provider add value if not exists 'amazon';
