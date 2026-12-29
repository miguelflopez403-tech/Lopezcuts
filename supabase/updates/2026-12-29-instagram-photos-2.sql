-- The other 11 photos from the Dec 25 and Dec 29, 2026 Instagram posts, added to the Full portfolio page (/portfolio).
-- They start OFF the homepage strip. Flip "On homepage" in Dashboard -> Portfolio if you want any there.
-- Safe to run more than once.
insert into public.portfolio_items (title, category, description, image_url, published, on_homepage, sort)
select v.c, v.c, '', v.u, true, false, v.s
from (values
  ('Burst Mullet', '/assets/img/portfolio/burst-mullet-dec24.jpg', 520),
  ('Burst Mullet', '/assets/img/portfolio/burst-mullet-dec24-2.jpg', 521),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec24.jpg', 423),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec27.jpg', 424),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec27-2.jpg', 425),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec27-3.jpg', 426),
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec27-4.jpg', 427),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-dec27-2.jpg', 323),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-dec27-3.jpg', 324),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-dec27-4.jpg', 325),
  ('Taper Fade', '/assets/img/portfolio/taper-fade-dec27.jpg', 143)
) v(c, u, s)
where not exists (select 1 from public.portfolio_items p where p.image_url = v.u);
