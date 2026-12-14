-- Turn Brake Plus on for Jim Butler Centralia and Jim Butler Linn, starting December 14, 2026.
-- Applied only after the app version with the Brake Plus question is live.
update public.stores set brake_plus_start = '2026-12-14'
where id in ('396ae8d2-7c86-4ba7-bda4-c314abef2acb', 'ca0af90a-1ca2-4bd9-b43f-a3ecfe01bd19');
