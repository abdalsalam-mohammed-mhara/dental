<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // Appointment reminders. A channel without credentials is simply "not ready" and is never used.
    'whatsapp' => [ // WhatsApp Business Cloud API (Meta)
        'token' => env('WHATSAPP_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        // An approved template with 4 body variables: patient, clinic, date, time.
        'template' => env('WHATSAPP_TEMPLATE'),
        'language' => env('WHATSAPP_TEMPLATE_LANGUAGE', 'ar'),
        'version' => env('WHATSAPP_API_VERSION', 'v23.0'),
    ],

    'sms' => [
        'driver' => env('SMS_DRIVER'), // twilio | http
        'from' => env('SMS_FROM'),
        'twilio' => ['sid' => env('TWILIO_SID'), 'token' => env('TWILIO_TOKEN')],
        // Any gateway that accepts POST {to, message, sender} with a bearer key.
        'http' => ['url' => env('SMS_HTTP_URL'), 'key' => env('SMS_HTTP_KEY')],
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
