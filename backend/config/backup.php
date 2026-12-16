<?php

return [
    // 32 random bytes, base64. Create with `php artisan backup:key`. KEEP A COPY OFF THE SERVER:
    // without it no backup can ever be opened again.
    'key' => env('BACKUP_KEY'),

    // Where the encrypted files go. Copy this folder to another machine or cloud storage too.
    'path' => env('BACKUP_PATH') ?: storage_path('app/backups'),

    'keep_days' => (int) env('BACKUP_KEEP_DAYS', 14),

    // Folder that holds mysqldump / mysql when they are not on the PATH.
    'mysql_bin' => env('MYSQL_BIN_PATH', ''),
];
