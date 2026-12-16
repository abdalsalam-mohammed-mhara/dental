<?php

namespace App\Services;

use App\Models\Patient;

/**
 * Compares the drugs of a prescription with the allergies written on the patient's file.
 *
 * It matches names (Arabic and English) and a few common drug families. It is a reminder for the
 * prescriber, NOT a clinical drug database: "no match" never means "safe", which is why the
 * written allergies are always shown in full as well.
 */
class AllergyChecker
{
    /** Family => [words that name the family in an allergy note, drugs of the family]. */
    protected const FAMILIES = [
        'penicillin' => [['penicillin', 'بنسلين', 'بنسيلين'], ['penicillin', 'amoxicillin', 'amoxycillin', 'amoxil', 'augmentin', 'amoxiclav', 'ampicillin', 'flucloxacillin', 'cloxacillin', 'piperacillin', 'بنسلين', 'اموكسيسيلين', 'اموكسيسلين', 'اموكسيل', 'اوجمنتين', 'اوغمنتين', 'امبيسيلين', 'امبيسلين']],
        'cephalosporin' => [['cephalosporin', 'سيفالوسبورين'], ['cefalexin', 'cephalexin', 'cefuroxime', 'cefixime', 'ceftriaxone', 'cefotaxime', 'cefadroxil', 'zinnat', 'سيفالكسين', 'سيفيكسيم', 'سيفترياكسون', 'زينات']],
        'nsaid' => [['nsaid', 'مسكنات', 'مضادات الالتهاب'], ['ibuprofen', 'brufen', 'diclofenac', 'voltaren', 'cataflam', 'naproxen', 'ketoprofen', 'ketorolac', 'aspirin', 'mefenamic', 'ponstan', 'meloxicam', 'celecoxib', 'ايبوبروفين', 'بروفين', 'ديكلوفيناك', 'فولتارين', 'كتافلام', 'نابروكسين', 'اسبرين', 'بونستان']],
        'aspirin' => [['aspirin', 'اسبرين'], ['aspirin', 'ibuprofen', 'brufen', 'diclofenac', 'voltaren', 'naproxen', 'ketorolac', 'اسبرين', 'بروفين', 'ايبوبروفين', 'فولتارين', 'ديكلوفيناك']],
        'sulfa' => [['sulfa', 'sulpha', 'sulfonamide', 'سلفا'], ['sulfamethoxazole', 'co-trimoxazole', 'cotrimoxazole', 'bactrim', 'septrin', 'sulfadiazine', 'باكتريم', 'سبترين', 'سلفا']],
        'macrolide' => [['macrolide', 'erythromycin', 'ماكروليد', 'اريثروميسين'], ['erythromycin', 'azithromycin', 'zithromax', 'clarithromycin', 'klacid', 'اريثروميسين', 'ازيثروميسين', 'زيثروماكس', 'كلاريثروميسين']],
        'local anaesthetic' => [['lidocaine', 'lignocaine', 'anesthetic', 'anaesthetic', 'anesthesia', 'ليدوكايين', 'مخدر', 'تخدير', 'بنج'], ['lidocaine', 'lignocaine', 'xylocaine', 'articaine', 'septocaine', 'mepivacaine', 'prilocaine', 'bupivacaine', 'ليدوكايين', 'ارتيكايين', 'زيلوكايين']],
        'opioid' => [['codeine', 'opioid', 'morphine', 'كودايين', 'مورفين'], ['codeine', 'morphine', 'tramadol', 'solpadeine', 'كودايين', 'مورفين', 'ترامادول', 'سولبادين']],
    ];

    /** Too general to compare on their own. */
    protected const STOP_WORDS = ['حساسيه', 'شديده', 'خفيفه', 'ادويه', 'دواء', 'allergy', 'allergic', 'severe', 'mild', 'drug', 'drugs', 'none', 'يوجد', 'لايوجد', 'syrup', 'tablet', 'capsule', 'شراب', 'اقراص'];

    /**
     * @param  list<string>  $drugs
     * @return list<array{drug: string, allergy: string}>
     */
    public function conflicts(Patient $patient, array $drugs): array
    {
        $note = $this->normalize(trim((string) $patient->allergies));
        if ($note === '') {
            return [];
        }
        $words = [];
        foreach (preg_split('/[^\p{L}\p{N}-]+/u', $note) ?: [] as $word) {
            // "بالبنسلين" and "البنسلين" also mean "بنسلين".
            $word = preg_replace('/^(بال|لل|ال)/u', '', $word);
            if (mb_strlen($word) >= 4 && ! in_array($word, self::STOP_WORDS, true)) {
                $words[] = $word;
            }
        }

        $found = [];
        foreach (array_unique(array_filter($drugs)) as $drug) {
            if ($match = $this->match($this->normalize($drug), $note, $words)) {
                $found[] = ['drug' => (string) $drug, 'allergy' => $match];
            }
        }

        return $found;
    }

    protected function match(string $drug, string $note, array $words): ?string
    {
        foreach ($words as $word) {
            if (str_contains($drug, $word)) {
                return $word;
            }
        }
        foreach (self::FAMILIES as $family => [$names, $members]) {
            if ($this->containsAny($note, $names) && $this->containsAny($drug, $members)) {
                return $family;
            }
        }

        return null;
    }

    protected function containsAny(string $text, array $needles): bool
    {
        foreach ($needles as $needle) {
            if (str_contains($text, $needle)) {
                return true;
            }
        }

        return false;
    }

    /** Lower case, without diacritics, one form of alef / ya / ta marbuta. */
    protected function normalize(string $text): string
    {
        $text = preg_replace('/[\x{064B}-\x{0652}\x{0640}]/u', '', mb_strtolower($text));

        return strtr($text, ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ى' => 'ي', 'ة' => 'ه']);
    }
}
