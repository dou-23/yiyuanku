@echo off
cd /d "%~dp0"
node scripts/build.mjs && node server.mjs
