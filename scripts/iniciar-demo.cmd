@echo off
setlocal
rem Ensayo local con datos en memoria. No modifica .env.
pushd "%~dp0..\backend"
if errorlevel 1 exit /b 1
if not exist "node_modules\express\package.json" (
    echo Faltan dependencias. Ejecuta npm.cmd ci dentro de backend.
    popd
    exit /b 1
)
set "NODE_ENV=development"
set "DATA_SOURCE=memory"
set "PORT=3001"
set "FRONTEND_DIR=../frontend-comensal/comensal"
set "PANEL_DIR=../panel-restaurante"
set "LOG_REQUESTS=true"
echo Ensayo en memoria. Usar solo en una red privada de confianza.
echo Panel: http://localhost:3001/panel/
echo Cocina simulada: http://localhost:3001/panel/cocina/?demo=1
call npm.cmd start
set "RESULTADO=%ERRORLEVEL%"
popd
exit /b %RESULTADO%
