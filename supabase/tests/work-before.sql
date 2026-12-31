-- A site whose lists are still in its settings, for work.sql to move: an entry with no id, one id used twice, and fields nobody uses now.
insert into public.monitor_sites (id, name, token_sha256, settings) values ('00000000-0000-0000-0000-00000000d001', 'Moved', repeat('d1', 32), '{"timezone":"Europe/Dublin","jobs":[{"id":"j"}],
  "work":[{"id":"w3","title":"Third","state":"open","by":"Ana","at":30,"odd":[1]},{"id":"w2","title":"Second","state":"done","by":"Bo","at":20,"closedAt":25},{"id":"w2","title":"Twin","state":"dismissed","at":15},{"title":"No id","state":"open","by":"Ana","at":10}],
  "findings":[{"id":"R1:grip-time:20261201","robot":"R1","check":"Grip time","from":1,"answer":"wrong","cause":"x","by":"Ana","at":2,"snap":{"state":"new"}}],"fixes":[]}');
insert into public.monitor_site_members (site_id, user_id) values ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000a1');
