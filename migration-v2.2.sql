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
