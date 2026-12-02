<?php

namespace App\Support\Dental;

/**
 * FDI (ISO 3950) tooth notation and the chart vocabulary.
 * Quadrant digit 1-4 = permanent (8 teeth each), 5-8 = primary (5 teeth each).
 */
final class Teeth
{
    /** Surfaces: Mesial, Occlusal/Incisal, Distal, Buccal/Labial, Lingual/Palatal. */
    public const SURFACES = ['M', 'O', 'D', 'B', 'L'];

    /** Findings that sit on surfaces (the others describe the whole tooth). */
    public const SURFACE_CONDITIONS = ['caries', 'filling', 'sealant', 'fracture'];

    public const CONDITIONS = [
        'caries', 'filling', 'sealant', 'fracture',
        'crown', 'root_canal', 'implant', 'bridge', 'veneer', 'missing', 'needs_extraction',
    ];

    /** @return list<string> */
    public static function all(): array
    {
        $teeth = [];
        foreach ([1, 2, 3, 4] as $q) {
            foreach (range(1, 8) as $n) {
                $teeth[] = "{$q}{$n}";
            }
        }
        foreach ([5, 6, 7, 8] as $q) {
            foreach (range(1, 5) as $n) {
                $teeth[] = "{$q}{$n}";
            }
        }

        return $teeth;
    }

    public static function isValid(?string $tooth): bool
    {
        return $tooth !== null && in_array($tooth, self::all(), true);
    }

    /**
     * ["O","M","m"] → "MO" (unique, upper-case, fixed M-O-D-B-L order), or null when empty.
     * Returns false when a value is not a surface code.
     */
    public static function normalizeSurfaces(array|string|null $surfaces): string|false|null
    {
        if ($surfaces === null || $surfaces === '' || $surfaces === []) {
            return null;
        }
        $list = is_array($surfaces) ? $surfaces : str_split($surfaces);
        $list = array_unique(array_map(fn ($s) => strtoupper(trim((string) $s)), $list));
        if (array_diff($list, self::SURFACES) !== []) {
            return false;
        }

        return implode('', array_values(array_intersect(self::SURFACES, $list)));
    }
}
