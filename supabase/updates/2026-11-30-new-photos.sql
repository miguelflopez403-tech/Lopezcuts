-- Five photos from Nov 29, 2026 (best shots of each cut), added to the Full portfolio page (/portfolio).
-- They start OFF the homepage strip. Flip "On homepage" in Dashboard -> Portfolio if you want any there.
-- Safe to run more than once.
insert into public.portfolio_items (title, category, description, image_url, published, on_homepage, sort)
select v.c, v.c, '', v.u, true, false, v.s
from (values
  ('Burst Fade', '/assets/img/portfolio/burst-fade-nov29.jpg', 220),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-nov29.jpg', 420),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-nov29-2.jpg', 421),
  ('Taper Fade', '/assets/img/portfolio/taper-fade-nov29.jpg', 140),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-nov29.jpg', 320)
) v(c, u, s)
where not exists (select 1 from public.portfolio_items p where p.image_url = v.u);
