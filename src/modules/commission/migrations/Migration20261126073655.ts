import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126073655 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "commission_entry" drop constraint if exists "commission_entry_idempotency_key_unique";`);
    this.addSql(`create table if not exists "commission_entry" ("id" text not null, "parent_order_id" text not null, "vendor_order_id" text not null, "vendor_id" text not null, "currency_code" text not null, "gross_amount" integer not null, "commission_amount" integer not null, "net_amount" integer not null, "rate_bps" integer not null, "status" text check ("status" in ('pending', 'available', 'reversed')) not null default 'pending', "idempotency_key" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "commission_entry_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_commission_entry_idempotency_key_unique" ON "commission_entry" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_commission_entry_deleted_at" ON "commission_entry" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "commission_rule" ("id" text not null, "name" text not null, "rate_bps" integer not null, "vendor_id" text null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "commission_rule_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_commission_rule_deleted_at" ON "commission_rule" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "commission_entry" cascade;`);

    this.addSql(`drop table if exists "commission_rule" cascade;`);
  }

}
