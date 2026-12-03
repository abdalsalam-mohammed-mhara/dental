<?php

namespace App\Services;

use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Sequential document numbers per organization and year: INV-2026-000001.
 * Must be called inside a DB transaction; the row lock serializes concurrent requests,
 * and a rolled-back transaction gives its number back.
 */
class DocumentNumbers
{
    public function __construct(protected TenantContext $tenant) {}

    /** $at picks the numbering year (legacy imports keep the original document's year); default: now. */
    public function next(string $key, string $prefix, ?\DateTimeInterface $at = null): string
    {
        if (DB::transactionLevel() === 0) {
            throw new LogicException('DocumentNumbers::next() must run inside a transaction.');
        }

        $orgId = $this->tenant->id() ?? throw new LogicException('No organization for document number.');
        $year = (int) ($at ?? now())->format('Y');

        $row = DB::table('document_sequences')->where(['organization_id' => $orgId, 'key' => $key, 'year' => $year])->lockForUpdate()->first();

        if ($row) {
            $number = $row->last_number + 1;
            DB::table('document_sequences')->where('id', $row->id)->update(['last_number' => $number]);
        } else {
            $number = 1;
            DB::table('document_sequences')->insert(['organization_id' => $orgId, 'key' => $key, 'year' => $year, 'last_number' => 1]);
        }

        return sprintf('%s-%d-%06d', $prefix, $year, $number);
    }
}
