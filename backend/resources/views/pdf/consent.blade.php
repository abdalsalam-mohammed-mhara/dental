@extends('pdf.layout')
@section('title')
    <span class="doc">{{ $consent->title }}</span><br>
    <span dir="ltr">{{ $consent->number }}</span><br>
    المريض: <b>{{ $person($consent->patient) }}</b> <span class="muted" dir="ltr">{{ $consent->patient?->file_number }}</span>
@endsection
@section('content')
@if ($consent->status === 'revoked')<div class="void">إقرار ملغى — {{ $consent->revoke_reason }}</div>@endif
@if (! $proof['intact'])<div class="void">تنبيه: محتوى هذا الإقرار لا يطابق ما وُقّع عليه.</div>@endif
<div style="margin-top: 16px; font-size: 11.5pt;">{!! nl2br(e($consent->body)) !!}</div>
<table style="margin-top: 14mm;"><tr>
    <td width="50%" style="vertical-align: bottom;">
        الموقّع: <b>{{ $consent->signer_name }}</b> ({{ $consent->signer_relation === 'guardian' ? 'ولي الأمر' : 'المريض' }})<br>
        <span class="muted">وقت التوقيع: <span dir="ltr">{{ $date($consent->signed_at, true) }}</span><br>استلم التوقيع: {{ $consent->collector?->name ?? '—' }}</span>
    </td>
    <td width="50%" style="text-align: center;">@if ($proof['signature'])<img src="{{ $proof['signature'] }}" style="max-height: 28mm; max-width: 75mm;">@endif<div class="muted" style="border-top: 1px solid #94a3b8;">التوقيع</div></td>
</tr></table>
@endsection
