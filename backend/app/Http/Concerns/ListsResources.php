<?php

namespace App\Http\Concerns;

use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Uniform list handling: ?search=, ?filter[field]=, ?sort=-created_at, ?per_page= (max 100).
 * Only whitelisted columns can be filtered or sorted, so user input never reaches raw SQL.
 */
trait ListsResources
{
    /**
     * @param  list<string>  $searchable
     * @param  list<string>  $filterable
     * @param  list<string>  $sortable
     */
    protected function paginateList(Request $request, Builder $query, array $searchable = [], array $filterable = [], array $sortable = [], string $defaultSort = '-id'): LengthAwarePaginator
    {
        $search = trim((string) $request->query('search', ''));
        if ($search !== '' && $searchable !== []) {
            $query->where(function (Builder $q) use ($searchable, $search) {
                foreach ($searchable as $column) {
                    $q->orWhere($column, 'like', '%'.addcslashes($search, '%_\\').'%');
                }
            });
        }

        foreach ((array) $request->query('filter', []) as $field => $value) {
            if (in_array($field, $filterable, true) && $value !== '' && $value !== null) {
                is_array($value) ? $query->whereIn($field, $value) : $query->where($field, $value);
            }
        }

        $sort = (string) $request->query('sort', $defaultSort);
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $column = ltrim($sort, '-');
        if (in_array($column, [...$sortable, 'id'], true)) {
            $query->orderBy($query->getModel()->qualifyColumn($column), $direction);
        }

        $perPage = min(max((int) $request->query('per_page', 20), 1), 100);

        return $query->paginate($perPage)->withQueryString();
    }

    /**
     * ?from=YYYY-MM-DD&to=YYYY-MM-DD as whole days in the organization's timezone
     * (timestamps are stored in UTC, so a plain date compare would be off by the UTC offset).
     */
    protected function whereLocalDateRange(Request $request, Builder $query, string $column): void
    {
        $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);
        $tz = app(TenantContext::class)->organization()?->timezone ?: config('app.timezone');

        if ($from = $request->query('from')) {
            $query->where($column, '>=', CarbonImmutable::parse($from, $tz)->startOfDay()->utc());
        }
        if ($to = $request->query('to')) {
            $query->where($column, '<=', CarbonImmutable::parse($to, $tz)->endOfDay()->utc());
        }
    }
}
