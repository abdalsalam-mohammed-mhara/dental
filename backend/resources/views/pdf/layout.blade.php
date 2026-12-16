<html lang="ar" dir="rtl">
<head>
<style>
    body { color: #1e293b; line-height: 1.55; }
    table { width: 100%; border-collapse: collapse; }
    .head td { vertical-align: top; padding-bottom: 10px; border-bottom: 2px solid #be185d; }
    .org { font-size: 15pt; font-weight: bold; }
    .muted { color: #64748b; font-size: 9pt; }
    .doc { font-size: 14pt; font-weight: bold; color: #be185d; }
    .lines { margin-top: 14px; }
    .lines th { background: #f1f5f9; color: #475569; font-size: 9pt; padding: 6px 8px; text-align: right; border-bottom: 1px solid #cbd5e1; }
    .lines td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .n { text-align: left; }
    .totals { width: 45%; margin-top: 12px; }
    .totals td { padding: 3px 8px; }
    .totals .strong td { font-weight: bold; border-top: 1px solid #94a3b8; font-size: 11.5pt; }
    .box { margin-top: 14px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .void { margin-top: 10px; padding: 8px; border: 2px solid #e11d48; color: #e11d48; font-weight: bold; text-align: center; }
</style>
</head>
<body>
<table class="head"><tr>
    <td width="60%">
        @if ($logo)<img src="{{ $logo }}" style="max-height: 18mm; max-width: 45mm;"><br>@endif
        <span class="org">{{ $org->name }}</span><br>
        <span class="muted">{{ implode('، ', array_filter([$org->city, $org->address])) }}@if ($org->phone)<br>هاتف: <span dir="ltr">{{ $org->phone }}</span>@endif
        @if (! empty($org->settings['tax_number']))<br>الرقم الضريبي: <span dir="ltr">{{ $org->settings['tax_number'] }}</span>@endif</span>
    </td>
    <td width="40%">@yield('title')</td>
</tr></table>
@yield('content')
</body>
</html>
