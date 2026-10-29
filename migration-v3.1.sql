-- ============================================================
-- closet – messages personnels et paiements réservés aux admins
-- À lancer dans Supabase > SQL Editor > Run, après migration-v3.0.sql.
-- ============================================================

-- Lecture : dépenses (et ration) et paiements = admins seulement.
drop policy "lecture" on items;
create policy "lecture" on items for select to authenticated
  using (is_member() and (col not in ('expenses', 'payments') or is_admin()));

-- Écriture : dépenses, annonces, taux du jour et paiements = admins seulement.
drop policy "ecriture" on items;
create policy "ecriture" on items for insert to authenticated
  with check (is_member() and (col not in ('expenses', 'announcements', 'settings', 'payments') or is_admin()));

-- Modification : même règle, et chacun ne modifie/supprime que SES messages
-- (un admin peut supprimer ceux des autres).
drop policy "maj" on items;
create policy "maj" on items for update to authenticated
  using (is_member()
         and (col not in ('expenses', 'announcements', 'settings', 'payments') or is_admin())
         and (col <> 'messages' or data->>'uid' = auth.uid()::text or is_admin()))
  with check (is_member()
         and (col not in ('expenses', 'announcements', 'settings', 'payments') or is_admin())
         and (col <> 'messages' or data->>'uid' = auth.uid()::text or is_admin()));
