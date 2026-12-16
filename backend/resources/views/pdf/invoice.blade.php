@extends('pdf.layout')
@section('title')
    <span class="doc">فاتورة</span> <span dir="ltr">{{ $invoice->number }}</span><br>
    <span class="muted">التاريخ: <span dir="ltr">{{ $date($invoice->issued_at) }}</span></span><br>
    المريض: <b>{{ $person($invoice->patient) }}</b> <span class="muted" dir="ltr">{{ $invoice->patient?->file_number }}</span>
    @if ($invoice->doctor)<br>الطبيب: {{ $invoice->doctor->name }}@endif
@endsection
@section('content')
@if ($invoice->status === 'void')<div class="void">فاتورة ملغاة — {{ $invoice->void_reason }}</div>@endif
<table class="lines">
    <tr><th width="46%">البيان</th><th>الكمية</th><th>السعر</th><th>الخصم</th><th>الإجمالي</th></tr>
    @foreach ($invoice->items as $item)
        <tr>
            <td>{{ $item->description }}@if ($item->tooth_number) <span class="muted">(سن {{ $item->tooth_number }})</span>@endif</td>
            <td>{{ (float) $item->quantity }}</td>
            <td>{{ $money($item->unit_price) }}</td>
            <td>{{ (float) $item->discount ? $money($item->discount) : '—' }}</td>
            <td><b>{{ $money($item->total) }}</b></td>
        </tr>
    @endforeach
</table>
<table class="totals" align="left">
    <tr><td>المجموع</td><td class="n">{{ $money($invoice->subtotal) }}</td></tr>
    @if ((float) $invoice->discount)<tr><td>الخصم</td><td class="n">{{ $money($invoice->discount) }}</td></tr>@endif
    @if ((float) $invoice->tax)<tr><td>{{ $invoice->tax_name ?: 'الضريبة' }}@if ($invoice->tax_rate) ({{ (float) $invoice->tax_rate }}%)@endif</td><td class="n">{{ $money($invoice->tax) }}</td></tr>@endif
    <tr class="strong"><td>الإجمالي</td><td class="n">{{ $money($invoice->total) }}</td></tr>
    <tr><td>المدفوع</td><td class="n">{{ $money($invoice->paid_amount) }}</td></tr>
    @if ($invoice->insuranceDueCents() > 0)<tr><td>على التأمين ({{ $invoice->activeClaim?->company?->name }})</td><td class="n">{{ $money($invoice->insuranceDueCents() / 100) }}</td></tr>@endif
    @if ($invoice->status !== 'void')<tr class="strong"><td>المتبقي على المريض</td><td class="n">{{ $money(max(0, $invoice->balanceCents() - $invoice->insuranceDueCents()) / 100) }}</td></tr>@endif
</table>
@if ($invoice->notes)<div style="clear: both;"></div><div class="box">{!! nl2br(e($invoice->notes)) !!}</div>@endif
@endsection
