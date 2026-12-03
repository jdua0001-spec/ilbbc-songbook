-- Run this in Supabase SQL Editor. The public.is_editor() function must already exist.
create table if not exists public.biblical_lessons (
  id text primary key,
  title text not null,
  body text not null,
  category text not null,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.biblical_lessons drop constraint if exists biblical_lessons_category_check;
alter table public.biblical_lessons add constraint biblical_lessons_category_check check (category in ('Fundamental Bible Doctrines', 'Sunday School Lessons', 'Discipleship Lessons'));
alter table public.biblical_lessons enable row level security;
drop policy if exists "Anyone can read biblical lessons" on public.biblical_lessons;
create policy "Anyone can read biblical lessons" on public.biblical_lessons for select using (true);
drop policy if exists "Editors can manage biblical lessons" on public.biblical_lessons;
create policy "Editors can manage biblical lessons" on public.biblical_lessons for all using (public.is_editor()) with check (public.is_editor());
grant select on public.biblical_lessons to anon, authenticated;
grant insert, update, delete on public.biblical_lessons to authenticated;

-- Cebuano verse wording for the Soul Winning Guide is readable by everyone,
-- but only approved editors can change it. The app supplies temporary defaults.
create table if not exists public.soul_verse_edits (
  verse_reference text primary key,
  text text not null,
  updated_at timestamptz not null default now()
);

alter table public.soul_verse_edits enable row level security;
drop policy if exists "Anyone can read soul verse edits" on public.soul_verse_edits;
create policy "Anyone can read soul verse edits" on public.soul_verse_edits for select using (true);
drop policy if exists "Editors can manage soul verse edits" on public.soul_verse_edits;
create policy "Editors can manage soul verse edits" on public.soul_verse_edits for all using (public.is_editor()) with check (public.is_editor());
grant select on public.soul_verse_edits to anon, authenticated;
grant insert, update, delete on public.soul_verse_edits to authenticated;

insert into public.biblical_lessons (id, title, body, category, sort_order) values
('doctrine-bible', 'Ang Awtoridad ug Inspirasyon sa Bibliya', 'Ang Bibliya mao ang Pulong sa Dios ug kasaligan nga sukdanan sa pagtuo ug pagkinabuhi.

Mga basahon: 2 Timoteo 3:16-17; 2 Pedro 1:20-21; Salmo 119:105.

Pangunang pagtulon-an: Ang Kasulatan gihatag sa Dios ug nagatudlo kanato sa kamatuoran, pagtul-id, ug matarong nga pagkinabuhi. Ang matag magtutuo kinahanglan mobasa, magtuon, ug motuman niini.', 'Fundamental Bible Doctrines', 1),
('doctrine-god', 'Ang Doktrina sa Dios', 'Adunay usa lamang ka buhi ug matuod nga Dios. Siya balaan, matarong, mahigugmaon, walay sinugdanan ug walay katapusan.

Mga basahon: Deuteronomio 6:4; Salmo 90:2; Juan 4:24.

Pangunang pagtulon-an: Simbaha ang Dios lamang ug salig sa Iyang kinaiya ug saad.', 'Fundamental Bible Doctrines', 2),
('doctrine-christ', 'Ang Pagka-Dios ni Jesu-Cristo', 'Si Jesu-Cristo mao ang Anak sa Dios, Dios nga nagpakatawo, ug bugtong Manluluwas.

Mga basahon: Juan 1:1,14; Colosas 2:9; Juan 14:6.

Pangunang pagtulon-an: Si Jesus dili lamang magtutudlo; Siya ang Ginoo ug Manluluwas nga namatay ug nabanhaw alang kanato.', 'Fundamental Bible Doctrines', 3),
('doctrine-spirit', 'Ang Balaang Espiritu', 'Ang Balaang Espiritu Dios ug nagapuyo sa magtutuo, nagatudlo, nagagiya, ug nagahatag gahum sa pagsaksi.

Mga basahon: Juan 14:16-17,26; Buhat 1:8; Efeso 1:13-14.', 'Fundamental Bible Doctrines', 4),
('doctrine-sin', 'Ang Pagkamakasasala sa Tawo', 'Ang tanang tawo nakasala ug nagkinahanglan sa kaluwasan nga gikan sa Dios.

Mga basahon: Roma 3:10,23; Roma 6:23; Isaias 53:6.

Ang sala nagbulag sa tawo gikan sa Dios, apan si Cristo naghatag sa dalan sa pagpasig-uli.', 'Fundamental Bible Doctrines', 5),
('doctrine-salvation', 'Ang Kaluwasan Pinaagi sa Grasya', 'Ang kaluwasan gasa sa Dios pinaagi sa grasya, madawat pinaagi sa pagtuo kang Jesu-Cristo; dili kini maangkon pinaagi sa maayong buhat.

Mga basahon: Efeso 2:8-9; Tito 3:5; Roma 5:8.', 'Fundamental Bible Doctrines', 6),
('doctrine-repentance', 'Ang Paghinulsol ug Pagtuo', 'Ang paghinulsol mao ang pag-usab sa hunahuna mahitungod sa sala ug pagbalik ngadto sa Dios. Ang pagtuo mao ang pagsalig kang Jesu-Cristo isip Manluluwas.

Mga basahon: Buhat 20:21; Marcos 1:15; Roma 10:9-10.', 'Fundamental Bible Doctrines', 7),
('doctrine-security', 'Ang Kasegurohan sa Kaluwasan', 'Ang magtutuo makasalig sa saad sa Dios nga Siya magatipig sa Iyang mga anak.

Mga basahon: Juan 10:27-29; Roma 8:38-39; 1 Juan 5:11-13.', 'Fundamental Bible Doctrines', 8),
('doctrine-church', 'Ang Lokal nga Iglesia sa Bag-ong Tugon', 'Ang lokal nga iglesia usa ka pundok sa mga magtutuo nga nagatigom aron mosimba, magtinabangay, magtudlo sa Pulong, ug motuman sa sugo ni Cristo.

Mga basahon: Buhat 2:41-42; 1 Corinto 12:27; Hebreo 10:24-25.', 'Fundamental Bible Doctrines', 9),
('doctrine-ordinances', 'Ang Bautismo ug Panihapon sa Ginoo', 'Ang bautismo sa magtutuo naghulagway sa iyang pag-ila kang Cristo sa Iyang kamatayon, paglubong, ug pagkabanhaw. Ang Panihapon sa Ginoo usa ka handumanan sa Iyang halad.

Mga basahon: Roma 6:3-4; 1 Corinto 11:23-26.', 'Fundamental Bible Doctrines', 10),
('doctrine-prayer', 'Ang Pag-ampo ug Kristohanong Pagkinabuhi', 'Ang magtutuo gitawag sa pag-ampo, pagtubo sa pagtuo, pagpakita sa gugma, ug pagkinabuhi nga makapahimuot sa Dios.

Mga basahon: 1 Tesalonica 5:17; Galacia 5:22-23; Colosas 3:12-17.', 'Fundamental Bible Doctrines', 11),
('doctrine-return', 'Ang Ikaduhang Pag-anhi ni Cristo', 'Ang Bibliya nagtudlo nga mobalik si Jesu-Cristo sumala sa Iyang saad. Busa magkinabuhi kita nga matinud-anon ug andam.

Mga basahon: Juan 14:1-3; Buhat 1:11; Tito 2:13.', 'Fundamental Bible Doctrines', 12),
('doctrine-heaven-hell', 'Ang Langit ug Impiyerno', 'Ang Bibliya nagtudlo sa walay katapusang padulngan sa tawo. Ang Dios matarong ug ang kaluwasan anaa lamang kang Cristo.

Mga basahon: Juan 14:1-3; Pinadayag 20:11-15; Mateo 25:46.', 'Fundamental Bible Doctrines', 13),
('doctrine-evangelism', 'Ang Ebanghelyo ug mga Misyon', 'Ang iglesia ug matag magtutuo adunay responsibilidad sa pagpaambit sa maayong balita ni Jesu-Cristo ug pagtabang sa pagtudlo sa tanang nasud.

Mga basahon: Roma 1:16; Mateo 28:19-20; Buhat 1:8.', 'Fundamental Bible Doctrines', 14),
('doctrine-great-commission', 'Ang Dakong Sugo', 'Gisugo ni Jesus ang Iyang mga tinun-an sa paghimo og mga tinun-an sa tanang kanasoran, pagbautismo, ug pagtudlo sa pagtuman sa Iyang mga sugo.

Mga basahon: Mateo 28:18-20.', 'Fundamental Bible Doctrines', 15),
('ss-creation', 'Ang Dios Naghimo sa Kalibutan', 'Ang Dios mao ang Magbubuhat sa langit ug yuta ug sa tanang butang nga anaa niini. Ang Iyang paglalang nagpakita sa Iyang gahum ug kaalam.

Mga basahon: Genesis 1:1; Genesis 1:26-31; Salmo 19:1.', 'Sunday School Lessons', 16),
('ss-noah', 'Si Noe ug ang Arka', 'Si Noe mituman sa Dios bisan pa nga wala mosunod ang kadaghanan. Ang iyang kinabuhi nagpahinumdom kanato sa pagtuo ug pagkamasinugtanon.

Mga basahon: Genesis 6:9-22; Genesis 7:1-5; Hebreo 11:7.', 'Sunday School Lessons', 17),
('ss-abraham', 'Ang Tawag sa Dios kang Abraham', 'Gitawag sa Dios si Abraham ug misaad nga panalanginan siya. Mitubag si Abraham pinaagi sa pagtuo ug pagsunod.

Mga basahon: Genesis 12:1-4; Genesis 15:1-6; Hebreo 11:8-10.', 'Sunday School Lessons', 18),
('ss-moses', 'Si Moises ug ang Pagpagawas sa Israel', 'Gigamit sa Dios si Moises sa pagpangulo sa Israel gikan sa pagkaulipon sa Ehipto. Ang Dios matinumanon sa Iyang mga saad.

Mga basahon: Exodo 3:1-12; Exodo 12:31-42; Exodo 14:13-31.', 'Sunday School Lessons', 19),
('ss-birth-jesus', 'Ang Pagkatawo ni Jesu-Cristo', 'Natuman ang saad sa Dios sa pagpadala sa Manluluwas. Ang pagkatawo ni Jesus nagdala sa maayong balita sa kaluwasan.

Mga basahon: Lucas 1:26-38; Lucas 2:1-20; Mateo 1:18-25.', 'Sunday School Lessons', 20),
('ss-miracles', 'Ang mga Milagro ni Jesus', 'Ang mga milagro ni Jesus nagpakita sa Iyang gahum ug kalooy ug nagpamatuod sa Iyang pagkatawo.

Mga basahon: Marcos 4:35-41; Juan 6:1-14; Juan 11:1-44.', 'Sunday School Lessons', 21),
('ss-cross-resurrection', 'Ang Kamatayon ug Pagkabanhaw ni Cristo', 'Namatay si Jesus alang sa atong mga sala ug nabanhaw sa ikatulong adlaw. Kini ang sentro sa mensahe sa Ebanghelyo.

Mga basahon: 1 Corinto 15:1-8; Isaias 53:4-6; Lucas 24:1-8.', 'Sunday School Lessons', 22),
('ss-prayer', 'Pag-ampo ug Pagsalig sa Dios', 'Gitudloan kita ni Jesus sa pag-ampo ug pagsalig sa atong Langitnong Amahan. Ang pag-ampo dili pasundayag kondili kinasingkasing nga pakig-uban sa Dios.

Mga basahon: Mateo 6:5-13; Filipos 4:6-7; 1 Pedro 5:7.', 'Sunday School Lessons', 23),
('discipleship-assurance', 'Kasegurohan sa Kaluwasan', 'Ang kaluwasan gasa sa Dios pinaagi sa pagtuo kang Jesu-Cristo. Ang magtutuo makasalig sa saad sa Dios, dili sa pagbati o sa kahingpitan sa kaugalingong binuhatan.

Mga basahon: Juan 5:24; Roma 8:1, 38-39; 1 Juan 5:11-13.

Pangunang pagtulon-an: Ang Dios matinumanon sa Iyang Pulong. Ang magtutuo motubo ug mosunod kang Cristo isip bunga sa kaluwasan, dili aron paliton kini.

Hisguti: Unsa ang basihan sa imong kasegurohan sa kaluwasan? Asa ka modangop kon magduhaduha ka?', 'Discipleship Lessons', 1),
('discipleship-word', 'Pagbasa ug Pagkinabuhi Sumala sa Pulong sa Dios', 'Ang Bibliya mao ang Pulong sa Dios ug giya sa magtutuo sa pagtuo ug pagkinabuhi. Basaha kini kanunay, sabta ang konteksto, ug tumana ang kamatuoran nga imong nakat-onan.

Mga basahon: Salmo 119:9-11, 105; 2 Timoteo 3:16-17; Santiago 1:22-25.

Pangunang pagtulon-an: Sugdi sa pagbasa sa Ebanghelyo ni Juan, pipila ka bersikulo matag adlaw. Pangayoa sa Dios ang pagsabot ug isulat ang usa ka kamatuoran ug usa ka paagi sa pagtuman niini.

Hisguti: Unsay imong nakat-onan karong semanaha? Unsaon nimo kini pagtuman?', 'Discipleship Lessons', 2),
('discipleship-prayer', 'Pag-ampo ug Pakig-uban sa Dios', 'Ang pag-ampo mao ang kinasingkasing nga pakig-istorya sa Dios. Pinasikad sa Iyang Pulong, moduol kita uban ang pagdayeg, pagpasalamat, pagsugid sa sala, ug pagpangayo sa Iyang tabang.

Mga basahon: Mateo 6:9-13; Filipos 4:6-7; 1 Tesalonica 5:17.

Pangunang pagtulon-an: Ang pag-ampo dili pamaagi sa pagpugos sa Dios. Salig sa Iyang kaalam ug kabubut-on, ug pag-ampo usab alang sa uban.

Hisguti: Unsay makatabang kanimo sa paghimo og matinud-anong panahon sa pag-ampo matag adlaw?', 'Discipleship Lessons', 3),
('discipleship-growth', 'Pagtubo sa Bag-ong Kinabuhi kang Cristo', 'Ang magtutuo adunay bag-ong kinabuhi diha kang Cristo. Ang pagtubo naglakip sa pagbiya sa sala, pagsunod sa Pulong, pagsalig sa tabang sa Balaang Espiritu, ug pagpakita sa kinaiya ni Cristo.

Mga basahon: 2 Corinto 5:17; Galacia 5:16, 22-23; Colosas 3:1-17.

Pangunang pagtulon-an: Ang pagtubo usa ka proseso. Kon mapakyas, duol sa Dios, isugid ang sala, dawata ang Iyang kapasayloan, ug pangayo og tabang sa pagtuman.

Hisguti: Unsang batasana ang gusto nimong tugotan sa Dios nga usbon? Kinsa ang makatabang ug moampo uban kanimo?', 'Discipleship Lessons', 4),
('discipleship-baptism', 'Bautismo sa Magtutuo', 'Ang bautismo alang sa tawo nga personal nang misalig kang Jesu-Cristo. Pinaagi sa pagtuslob sa tubig, ang magtutuo nagpakita sa iyang pag-ila sa kamatayon, paglubong, ug pagkabanhaw ni Cristo. Ang bautismo dili maoy makaluwas; kini lakang sa pagkamasinugtanon human sa pagtuo.

Mga basahon: Mateo 28:19-20; Buhat 2:41; Roma 6:3-4; Buhat 8:36-38.

Pangunang pagtulon-an: Hisguti ang kahulogan sa bautismo uban sa pastor ug sa inyong iglesia ug pangutana bahin sa sunod nga lakang sa pagkamasinugtanon.

Hisguti: Unsay gisimbolo sa bautismo? Ngano nga ang magtutuo magpabautismo human mosalig kang Cristo?', 'Discipleship Lessons', 5),
('discipleship-church', 'Ang Lokal nga Iglesia ug Panag-uban', 'Gibutang sa Dios ang magtutuo diha sa lawas ni Cristo aron mosimba, magtuon sa Pulong, mag-ampo, mag-alagad, ug magdasigay. Ang lokal nga iglesia motabang sa magtutuo nga motubo ug magpabilin nga matinud-anon.

Mga basahon: Buhat 2:41-42; 1 Corinto 12:12-27; Hebreo 10:24-25.

Pangunang pagtulon-an: Pangitaa ang panag-uban sa lokal nga iglesia nga nagtudlo sa Bibliya. Pakigkita sa pastor ug pangutana unsaon pag-apil sa mga pagtigom ug pag-alagad.

Hisguti: Sa unsang paagi makatabang ang ubang magtutuo sa imong pagtubo? Unsaon nimo pagdasig kanila?', 'Discipleship Lessons', 6),
('discipleship-service', 'Pag-alagad ug Pagdumala sa Gasa sa Dios', 'Ang Dios naghatag sa matag magtutuo og panahon, kahinguhaan, abilidad, ug kahigayonan sa pag-alagad. Mag-alagad kita uban ang gugma ug pagpaubos, dili aron mangita og pagdayeg kondili aron mapasidunggan si Cristo ug matabangan ang uban.

Mga basahon: Roma 12:1-8; 1 Pedro 4:10-11; Marcos 10:45.

Pangunang pagtulon-an: Sugdi sa matinud-anong pag-alagad sa pamilya ug iglesia. Pangayo og tambag sa pastor o lider sa pagpili og buluhaton nga makatabang sa uban.

Hisguti: Unsang abilidad o kahigayonan ang imong magamit sa pagtabang sa uban karong semanaha?', 'Discipleship Lessons', 7),
('discipleship-witness', 'Pagpaambit sa Ebanghelyo ug Paghimo og Tinun-an', 'Gisugo ni Jesus ang Iyang mga tinun-an sa pagpaambit sa Ebanghelyo ug pagtudlo sa uban sa pagsunod Kaniya. Magpamatuod kita pinaagi sa matinud-anong mga pulong ug maayong kinabuhi, uban ang kalumo ug pagtahod.

Mga basahon: Mateo 28:18-20; Buhat 1:8; Roma 1:16; 1 Pedro 3:15.

Pangunang pagtulon-an: Sugdi pinaagi sa pag-ampo alang sa usa ka tawo, paminawa siya, ug ipaambit ang maayong balita gikan sa Bibliya. Kon adunay motuo, tabangi siya sa pagsugod sa pagbasa sa Pulong ug sa pagpangita og panag-uban sa lokal nga iglesia.

Hisguti: Kinsa ang imong maampoan ug maistoryahan uban ang pagtugot ug pagtahod?', 'Discipleship Lessons', 8)
on conflict (id) do nothing;
