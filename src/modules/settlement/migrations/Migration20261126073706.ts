import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126073706 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "settlement" drop constraint if exists "settlement_idempotency_key_unique";`);
    this.addSql(`create table if not exists "settlement" ("id" text not null, "vendor_id" text not null, "amount" integer not null, "currency_code" text not null, "status" text check ("status" in ('pending', 'processing', 'paid', 'failed')) not null default 'pending', "idempotency_key" text not null, "note" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "settlement_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_settlement_idempotency_key_unique" ON "settlement" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_settlement_deleted_at" ON "settlement" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "settlement" cascade;`);
  }

}
