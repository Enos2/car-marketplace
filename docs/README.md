<!--
=============================================================
FILE: docs/README.md
PURPOSE: The map of the documents folder: what each document is for and
         when to open it. Every document in this folder must be listed here
         (a test checks it).
PROJECT: Rotavo Motors
=============================================================
-->

# Rotavo Motors: documents

Start here. Each line says when to open the document.

| Document | Open it when |
|---|---|
| [`COMMANDS.md`](COMMANDS.md) | You want to know which command to run, and whether it changes data |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | You are putting the site live or changing how it is hosted |
| [`SECURITY.md`](SECURITY.md) | You want to know what is protected, what is not, or how to report a problem |
| [`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md) | Something has gone wrong: a leak, an attack or an outage |
| [`MONITORING.md`](MONITORING.md) | You are setting up uptime checks and the error alert email |
| [`WARNINGS.md`](WARNINGS.md) | You see a warning on the admin security page, or a "needs your attention" item on the seller dashboard, and want to know what it means |
| [`NOTIFICATIONS.md`](NOTIFICATIONS.md) | You want to know which notices exist, who gets them and which can be switched off |
| [`JOBS.md`](JOBS.md) | You want to know which background jobs run, when, and how to tell one has stopped |
| [`AUDIT.md`](AUDIT.md) | You are reading the audit log and want to know what an entry means, or which warning reads it |

## A good first read

1. `COMMANDS.md`, to run the checks.
2. `DEPLOYMENT.md`, to go live.
3. `SECURITY.md`, to know the limits.
4. `INCIDENT_RESPONSE.md`, before you need it.

Settings live in the project-root `.env` (there is no `backend\.env`) and, on
Render, in the dashboard under Environment. No document here contains a secret.

<!--
=============================================================
END OF FILE: docs/README.md
PROJECT: Rotavo Motors
=============================================================
-->