import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126073701 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "seller_ledger_entry" drop constraint if exists "seller_ledger_entry_idempotency_key_unique";`);
    this.addSql(`create table if not exists "seller_ledger_entry" ("id" text not null, "vendor_id" text not null, "entry_type" text check ("entry_type" in ('sale', 'commission', 'refund', 'adjustment', 'payout')) not null, "amount" integer not null, "currency_code" text not null, "reference_type" text not null, "reference_id" text not null, "idempotency_key" text not null, "note" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "seller_ledger_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_seller_ledger_entry_idempotency_key_unique" ON "seller_ledger_entry" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_seller_ledger_entry_deleted_at" ON "seller_ledger_entry" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "seller_ledger_entry" cascade;`);
  }

}
