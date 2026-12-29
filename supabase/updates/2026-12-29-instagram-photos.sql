-- Photos from the Dec 25 and Dec 29, 2026 Instagram posts, added to the Full portfolio page (/portfolio).
-- They start OFF the homepage strip. Flip "On homepage" in Dashboard -> Portfolio if you want any there.
-- Safe to run more than once.
insert into public.portfolio_items (title, category, description, image_url, published, on_homepage, sort)
select v.c, v.c, '', v.u, true, false, v.s
from (values
  ('Modern Mullet', '/assets/img/portfolio/modern-mullet-dec23.jpg', 422),
  ('Taper Fade', '/assets/img/portfolio/taper-fade-dec23.jpg', 141),
  ('Taper Fade', '/assets/img/portfolio/taper-fade-dec23-2.jpg', 142),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-dec18.jpg', 321),
  ('Scissor Work', '/assets/img/portfolio/scissor-work-dec27.jpg', 322)
) v(c, u, s)
where not exists (select 1 from public.portfolio_items p where p.image_url = v.u);
