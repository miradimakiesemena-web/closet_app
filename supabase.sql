-- À coller dans Supabase > SQL Editor > Run
create table profiles(id uuid primary key references auth.users on delete cascade, name text, role text not null default 'en_attente' check(role in('en_attente','employe','admin')));
create table items(col text not null, id text not null, data jsonb not null, updated_at bigint not null, primary key(col,id));
alter table profiles enable row level security;
alter table items enable row level security;
create function is_admin() returns boolean language sql security definer stable set search_path=public as $$select exists(select 1 from profiles where id=auth.uid() and role='admin')$$;
create function is_member() returns boolean language sql security definer stable set search_path=public as $$select exists(select 1 from profiles where id=auth.uid() and role in('employe','admin'))$$;
create function new_user() returns trigger language plpgsql security definer set search_path=public as $$begin insert into profiles(id,name) values(new.id,new.raw_user_meta_data->>'name');return new;end$$;
create trigger on_signup after insert on auth.users for each row execute function new_user();
create policy "profil" on profiles for select using(id=auth.uid() or is_admin());
create policy "lecture" on items for select using(is_member() and (col<>'expenses' or is_admin()));
create policy "ecriture" on items for insert with check(is_member() and (col<>'expenses' or is_admin()));
create policy "maj" on items for update using(is_member() and (col<>'expenses' or is_admin())) with check(is_member() and (col<>'expenses' or is_admin()));
alter publication supabase_realtime add table items;
