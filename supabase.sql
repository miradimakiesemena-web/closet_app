-- ============================================================
-- closet – schéma Supabase
-- À coller dans Supabase > SQL Editor > Run (une seule fois)
-- ============================================================

-- 1. Tables ---------------------------------------------------
-- Profils : un par compte, le rôle décide des droits.
create table profiles (
  id   uuid primary key references auth.users on delete cascade,
  name text,
  role text not null default 'en_attente'
       check (role in ('en_attente', 'employe', 'admin'))
);

-- Éléments : dépenses, livraisons, notes, images, messages.
create table items (
  col        text   not null,  -- type d'élément (expenses, notes, ...)
  id         text   not null,
  data       jsonb  not null,
  updated_at bigint not null,
  primary key (col, id)
);

alter table profiles enable row level security;
alter table items    enable row level security;

-- 2. Fonctions de rôle ---------------------------------------
create function is_admin() returns boolean
  language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

create function is_member() returns boolean
  language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('employe', 'admin'))
$$;

-- 3. Création automatique du profil à l'inscription ----------
create function new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name) values (new.id, new.raw_user_meta_data->>'name');
  return new;
end
$$;

create trigger on_signup
  after insert on auth.users
  for each row execute function new_user();

-- 4. Règles d'accès -------------------------------------------
-- Chacun lit son profil ; les admins lisent tous les profils.
create policy "profil" on profiles for select
  using (id = auth.uid() or is_admin());

-- Les membres lisent/écrivent les éléments, sauf les dépenses (admins seulement).
create policy "lecture" on items for select
  using (is_member() and (col <> 'expenses' or is_admin()));

create policy "ecriture" on items for insert
  with check (is_member() and (col <> 'expenses' or is_admin()));

create policy "maj" on items for update
  using      (is_member() and (col <> 'expenses' or is_admin()))
  with check (is_member() and (col <> 'expenses' or is_admin()));

-- 5. Temps réel (chat et synchronisation en direct) ---------
alter publication supabase_realtime add table items;

-- ============================================================
-- closet v2.2 – Supabase Storage pour les images du catalogue
-- À coller dans Supabase > SQL Editor > Run (une seule fois)
-- ============================================================

-- Bucket public « catalogue » (adresses d'images non devinables)
insert into storage.buckets (id, name, public)
values ('catalogue', 'catalogue', true)
on conflict (id) do nothing;

-- Seuls les membres validés peuvent envoyer des images
create policy "catalogue_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'catalogue' and public.is_member());
