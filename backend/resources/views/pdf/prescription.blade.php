@extends('pdf.layout')
@section('title')
    <span class="doc">وصفة طبية</span> <span dir="ltr">{{ $rx->number }}</span><br>
    <span class="muted">التاريخ: <span dir="ltr">{{ $date($rx->prescribed_at) }}</span></span><br>
    المريض: <b>{{ $person($rx->patient) }}</b> <span class="muted" dir="ltr">{{ $rx->patient?->file_number }}</span>
    @if ($rx->patient?->date_of_birth)<br><span class="muted">العمر: {{ $rx->patient->date_of_birth->age }}</span>@endif
@endsection
@section('content')
@if ($rx->status === 'cancelled')<div class="void">وصفة ملغاة — {{ $rx->cancel_reason }}</div>@endif
<table class="lines">
    <tr><th width="6%">#</th><th width="40%">الدواء</th><th>الجرعة والمدة</th><th width="12%">الكمية</th></tr>
    @foreach ($rx->items as $item)
        <tr>
            <td>{{ $loop->iteration }}</td>
            <td><b>{{ $item->drug_name }}</b></td>
            <td>{{ implode(' · ', array_filter([$item->dose, $item->frequency, $item->duration, $item->route])) ?: '—' }}@if ($item->instructions)<br><span class="muted">{{ $item->instructions }}</span>@endif</td>
            <td>{{ (float) $item->quantity }}</td>
        </tr>
    @endforeach
</table>
@if ($rx->notes)<div class="box">{!! nl2br(e($rx->notes)) !!}</div>@endif
<table style="margin-top: 22mm;"><tr><td width="55%"></td><td style="border-top: 1px solid #94a3b8; padding-top: 4px; text-align: center;">الطبيب: {{ $rx->doctor?->name ?? '—' }}<br><span class="muted">التوقيع والختم</span></td></tr></table>
@endsection
