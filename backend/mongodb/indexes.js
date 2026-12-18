// MongoDB index script for Phase 2 Activity Reports (/dashboard/report)
// Run in mongosh against your IMPACT database:
//   mongosh "<connection-string>" backend/mongodb/indexes.js

db.getCollection("linksharing").createIndex(
  { session_start_time_iso: 1, client: 1, rolename: 1 },
  {
    name: "idx_linksharing_report_start_client_role",
    background: true
  }
);

// Optional covering index when `rlinksharing` is the physical collection name:
if (db.getCollectionNames().indexOf("rlinksharing") !== -1) {
  db.getCollection("rlinksharing").createIndex(
    { session_start_time_iso: 1, client: 1, rolename: 1 },
    {
      name: "idx_rlinksharing_report_start_client_role",
      background: true
    }
  );
}
