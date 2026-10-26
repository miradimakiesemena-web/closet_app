# closet v2.2

**Nouveautés v2.2** : compression d’image + Supabase Storage, bilans mensuels avec comparaison, catalogue (ex-galerie) avec bouton Enregistrer, page Ration.
**Mise à jour d’une installation existante** : exécuter `migration-v2.2.sql` dans Supabase (SQL Editor), puis remplacer les fichiers sur GitHub.

# closet – déploiement GitHub + Vercel + Supabase

## 1. Supabase (base de données et comptes)
1. Créez un compte sur supabase.com puis un projet (région Europe).
2. SQL Editor > New query : collez `supabase.sql` > Run.
3. Project Settings > API : copiez **Project URL** et la clé **anon public**. Collez-les dans `config.js`.
4. (Recommandé) Authentication > Providers > Email : décochez « Confirm email » si vous voulez éviter la validation par e-mail.

## 2. GitHub
1. Créez un dépôt (privé) sur github.com.
2. Envoyez-y tous les fichiers de ce dossier (Add file > Upload files, glissez-déposez).

## 3. Vercel
1. Sur vercel.com : Add New > Project > importez le dépôt GitHub. Aucun réglage : Framework « Other », rien à construire.
2. Deploy. Vous obtenez une adresse permanente (domaine perso possible dans Settings > Domains).
3. Chaque modification poussée sur GitHub redéploie automatiquement.

## 4. Premier administrateur et équipe
1. Ouvrez l’adresse, « Créer un compte » avec votre e-mail.
2. Supabase > Table Editor > `profiles` : passez votre `role` à `admin`.
3. Chaque employé crée son compte ; vous passez son `role` à `employe` (ou `admin`) pour l’activer. Les comptes `en_attente` n’ont accès à rien.
4. Sur téléphone : ouvrez l’adresse puis « Ajouter à l’écran d’accueil ».

## Limites
- Seuls les admins lisent les dépenses (règle appliquée côté serveur).
- Images ≈ 180 Ko max chacune (stockées dans la base).
- Lecture limitée à 1000 éléments à l’ouverture ; au-delà, prévoir une pagination.
