@extends('pdf.layout')
@section('title')
    <span class="doc">إيصال قبض</span> <span dir="ltr">{{ $payment->number }}</span><br>
    <span class="muted">التاريخ: <span dir="ltr">{{ $date($payment->paid_at, true) }}</span></span>
@endsection
@section('content')
@if ($payment->status === 'void')<div class="void">إيصال ملغى — {{ $payment->void_reason }}</div>@endif
@php($methods = ['cash' => 'نقداً', 'card' => 'بطاقة', 'bank_transfer' => 'تحويل مصرفي', 'cheque' => 'شيك', 'insurance' => 'تأمين', 'other' => 'أخرى'])
<table class="lines">
    <tr><td width="30%">استلمنا من</td><td><b>{{ $person($payment->patient) }}</b> <span class="muted" dir="ltr">{{ $payment->patient?->file_number }}</span></td></tr>
    <tr><td>المبلغ</td><td><b style="font-size: 14pt;">{{ $money($payment->amount) }}</b></td></tr>
    <tr><td>طريقة الدفع</td><td>{{ $methods[$payment->method] ?? $payment->method }}@if ($payment->reference) — <span dir="ltr">{{ $payment->reference }}</span>@endif</td></tr>
    @if ($payment->allocations->isNotEmpty())
        <tr><td>عن الفواتير</td><td>@foreach ($payment->allocations as $a)<span dir="ltr">{{ $a->invoice?->number }}</span> ({{ $money($a->amount) }})@if (! $loop->last)، @endif @endforeach</td></tr>
    @endif
    <tr><td>المستلم</td><td>{{ $payment->receiver?->name ?? '—' }}</td></tr>
</table>
@endsection
