@echo off
set NODE_PATH=%TEMP%\qa-deps\node_modules
cd /d C:\xampp\htdocs\Elysium
node qa\road-audit.cjs > qa\audit-20261020\road-audit.log 2>&1
echo ROAD_AUDIT_EXIT=%ERRORLEVEL% >> qa\audit-20261020\road-audit.log
node qa\walkability.cjs > qa\audit-20261020\walkability.log 2>&1
echo WALKABILITY_EXIT=%ERRORLEVEL% >> qa\audit-20261020\walkability.log
node qa\street-terminals.cjs 900 > qa\audit-20261020\street-terminals.log 2>&1
echo STREET_TERMINALS_EXIT=%ERRORLEVEL% >> qa\audit-20261020\street-terminals.log
node qa\human-presence.cjs 180 > qa\audit-20261020\human-presence.log 2>&1
echo HUMAN_PRESENCE_EXIT=%ERRORLEVEL% >> qa\audit-20261020\human-presence.log
node qa\perf.cjs > qa\audit-20261020\perf.log 2>&1
echo PERF_EXIT=%ERRORLEVEL% >> qa\audit-20261020\perf.log
echo ALL_DONE > qa\audit-20261020\audits.done
