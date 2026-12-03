<?php

namespace Database\Seeders;

use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([CatalogSeeder::class, PermissionSeeder::class, PlanSeeder::class]);

        $this->seedSuperAdmin();
        $this->call(DemoAccountsSeeder::class);
    }

    /**
     * The first super admin comes from the environment, never from code.
     * Set SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD in .env, run the seeder, then remove the password.
     */
    protected function seedSuperAdmin(): void
    {
        $email = env('SUPER_ADMIN_EMAIL');
        $password = env('SUPER_ADMIN_PASSWORD');

        if (! $email || ! $password) {
            $this->command?->warn('SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD not set: no super admin created.');

            return;
        }

        if (User::where('email', $email)->exists()) {
            return;
        }

        if (strlen($password) < 12) {
            $this->command?->error('SUPER_ADMIN_PASSWORD must be at least 12 characters.');

            return;
        }

        $user = new User(['name' => env('SUPER_ADMIN_NAME', 'Super Admin'), 'email' => $email, 'password' => $password]);
        $user->user_type = User::TYPE_PLATFORM;
        $user->save();
        $user->roles()->attach(Role::platform()->where('code', 'super_admin')->value('id'));

        $this->command?->info("Super admin {$email} created.");
    }
}
