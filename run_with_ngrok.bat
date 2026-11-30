@echo off
title UNO! Multiplayer Server + Ngrok
color 0A
echo ========================================================
echo        KHOI DONG SERVER UNO + NGROK ONLINE CHO BAN BE
echo ========================================================
echo 1. Dang khoi dong may chu UNO...
start cmd /k python server.py
timeout /t 2 >nul

echo 2. Dang khoi dong ngrok de lay link Online...
ngrok http 8080
pause
