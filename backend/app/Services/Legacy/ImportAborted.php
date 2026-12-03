<?php

namespace App\Services\Legacy;

use RuntimeException;

/** Stops a legacy import as a whole (unlike a single bad document, which is reported and skipped). */
class ImportAborted extends RuntimeException {}
