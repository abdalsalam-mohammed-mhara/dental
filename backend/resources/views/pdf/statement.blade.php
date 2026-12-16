@extends('pdf.layout')
@section('title')
    <span class="doc">كشف حساب</span><br>
    المريض: <b>{{ $person($patient) }}</b> <span class="muted" dir="ltr">{{ $patient->file_number }}</span>
    @if ($from || $to)<br><span class="muted">من <span dir="ltr">{{ $from ?: '—' }}</span> إلى <span dir="ltr">{{ $to ?: '—' }}</span></span>@endif
@endsection
@section('content')
@php($types = ['invoice' => 'فاتورة', 'payment' => 'إيصال قبض', 'insurance' => 'على التأمين'])
<table class="lines">
    <tr><th>التاريخ</th><th>المستند</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr>
    <tr><td colspan="4">الرصيد الافتتاحي</td><td>{{ $money($statement['opening_balance']) }}</td></tr>
    @foreach ($statement['entries'] as $e)
        <tr>
            <td dir="ltr" style="text-align: right;">{{ $date($e['date']) }}</td>
            <td>{{ $types[$e['type']] ?? $e['type'] }} <span dir="ltr">{{ $e['number'] }}</span></td>
            <td>{{ (float) $e['debit'] ? $money($e['debit']) : '' }}</td>
            <td>{{ (float) $e['credit'] ? $money($e['credit']) : '' }}</td>
            <td>{{ $money($e['balance']) }}</td>
        </tr>
    @endforeach
    <tr><td colspan="4"><b>الرصيد الختامي</b></td><td><b>{{ $money($statement['closing_balance']) }}</b></td></tr>
</table>
@endsection
