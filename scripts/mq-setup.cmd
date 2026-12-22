@echo off
REM One-time RabbitMQ setup for local development (run as Administrator).
REM Creates the fruitbowl user and enables the management UI, then restarts the service.
set "RABBIT_BIN=C:\Program Files\RabbitMQ Server\rabbitmq_server-4.4.2\sbin"

call "%RABBIT_BIN%\rabbitmqctl.bat" add_user fruitbowl fruitbowl
call "%RABBIT_BIN%\rabbitmqctl.bat" set_user_tags fruitbowl administrator
call "%RABBIT_BIN%\rabbitmqctl.bat" set_permissions -p / fruitbowl ".*" ".*" ".*"
call "%RABBIT_BIN%\rabbitmq-plugins.bat" enable rabbitmq_management

net stop RabbitMQ
net start RabbitMQ
echo [mq] Setup finished.
