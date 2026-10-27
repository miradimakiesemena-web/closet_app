-- ============================================================
-- closet v3.0 – profils, annonces (admins seulement), rôles
-- À lancer dans Supabase > SQL Editor > Run, APRÈS supabase.sql
-- et migration-v2.2.sql. À exécuter une seule fois.
-- ============================================================

-- 1. Profil étendu : pseudo, téléphone, bio, photo ------------
alter table profiles
  add column if not exists pseudo      text,
  add column if not exists phone       text,
  add column if not exists bio         text check (char_length(bio) <= 160),
  add column if not exists avatar_path text;

-- Chaque personne ne peut modifier QUE ses infos de profil.
-- Le rôle n'est jamais modifiable depuis l'application.
revoke update on profiles from authenticated, anon;
grant  update (name, pseudo, phone, bio, avatar_path) on profiles to authenticated;

create policy "profil_maj" on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- La page Équipe : les membres validés voient les profils des membres validés.
create policy "equipe" on profiles for select to authenticated
  using (is_member() and role in ('employe', 'admin'));

-- 2. Annonces et taux du jour : lus par tous les membres, écrits par les admins ----
-- (stockés dans items : col = 'announcements' et col = 'settings')
drop policy "ecriture" on items;
drop policy "maj"      on items;

create policy "ecriture" on items for insert to authenticated
  with check (is_member() and (col not in ('expenses', 'announcements', 'settings') or is_admin()));

create policy "maj" on items for update to authenticated
  using      (is_member() and (col not in ('expenses', 'announcements', 'settings') or is_admin()))
  with check (is_member() and (col not in ('expenses', 'announcements', 'settings') or is_admin()));

-- La policy « lecture » existante reste valable :
--   dépenses (et ration) = admins seulement, tout le reste = membres.

-- 3. Photos de profil -------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- Chacun envoie sa photo uniquement dans son propre dossier (avatars/<id>/...)
create policy "avatar_envoi" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
