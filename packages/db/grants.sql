-- Everything the web app and the worker may do. Runs after every migration, so new tables are
-- covered without editing this file.
grant usage on schema public, pgboss to asktwice_app;
grant select, insert, update, delete on all tables in schema public, pgboss to asktwice_app;
grant usage on all sequences in schema public, pgboss to asktwice_app;
grant execute on all functions in schema pgboss to asktwice_app;

-- The audit log can be added to but not rewritten. Deleting a family still removes its events,
-- because foreign key cascades run as the table owner.
revoke update, delete, truncate on audit_events from asktwice_app;
