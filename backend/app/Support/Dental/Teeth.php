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

    /**
     * Palmer / quadrant notation used at the desk and in the doctor's work order:
     * UR, UL, LR, LL (upper/lower, right/left of the patient) + 1-8 for permanent teeth
     * (1 = central incisor … 8 = wisdom tooth) or A-E for primary (milk) teeth
     * (A = central incisor … E = second molar). Example: UR6 = upper right first molar.
     *
     * @return list<string>
     */
    public static function palmer(): array
    {
        $codes = [];
        foreach (['UR', 'UL', 'LR', 'LL'] as $q) {
            foreach (range(1, 8) as $n) {
                $codes[] = $q.$n;
            }
        }
        foreach (['UR', 'UL', 'LR', 'LL'] as $q) {
            foreach (['A', 'B', 'C', 'D', 'E'] as $l) {
                $codes[] = $q.$l;
            }
        }

        return $codes;
    }

    /** FDI "16" → "UR6", "55" → "URE"; null when not a tooth. */
    public static function toPalmer(?string $fdi): ?string
    {
        if (! self::isValid($fdi)) {
            return null;
        }
        $q = (int) $fdi[0];
        $n = (int) $fdi[1];
        $quadrant = [1 => 'UR', 2 => 'UL', 3 => 'LL', 4 => 'LR'][$q > 4 ? $q - 4 : $q];

        return $quadrant.($q > 4 ? 'ABCDE'[$n - 1] : $n);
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
