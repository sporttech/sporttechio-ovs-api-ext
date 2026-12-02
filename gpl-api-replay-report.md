# Проверка GPL API на журнале полуфинала 2026

Локально воспроизвёл оригинальный журнал соревнования «ГПЛ Полуфинал 2026», этап 5, ЦСКА — Локомотив. Проверил **35 префиксов и все 8 маршрутов GPL**. После полного воспроизведения адаптер вернул **6 дуэлей, 1 челлендж и счёт 16:14**. Ответы совпали с публичным стендом по данным и порядку строк после исключения URL фото, флагов и силуэтов, которые зависят от окружения. [Публичный протокол OVS](https://sporttech.io/events/561d79ed-7259-463d-74f7-f1159029f003/ovs/stages/5/results?team)

Полный локальный стенд оставлен запущенным. [OVS на порту 9027](http://127.0.0.1:9027/stages/5/results?team) · [Каталог адаптера на порту 3331](http://127.0.0.1:3331/) · [JSON протокола](http://127.0.0.1:3331/gpl/match?stage=5)

## Назначение спортсменов

| Строки журнала включительно | Действие в OVS | Что отдаёт GPL |
| --- | --- | --- |
| 303–306 | Созданы выступления, в выступлении 70 присутствует ссылка на спортсмена 73. Его карточка ещё пустая | В `/gpl` есть строка группы 2 с пустыми `name` и `gender`, `teamID=-1`. В мужские и женские выборки она не попадает. `/gpl/match` возвращает `[]`. [JSON 303](/tmp/gpl-replay-report.AaLZYb/line-303/endpoints.json) · [JSON 304](/tmp/gpl-replay-report.AaLZYb/line-304/endpoints.json) · [JSON 305](/tmp/gpl-replay-report.AaLZYb/line-305/endpoints.json) · [JSON 306](/tmp/gpl-replay-report.AaLZYb/line-306/endpoints.json) |
| 307 | В карточке 73 появились имя, фамилия и пол | Даниил Новиков виден в `/gpl`, `/gpl/male` и `/gpl/group/2/male`. `teamID` ещё равен `-1`. [JSON 307](/tmp/gpl-replay-report.AaLZYb/line-307/endpoints.json) |
| 308 | Выступлению 70 назначена команда `Team=1` | В тех же таблицах у Новикова `teamID=1`, то есть Локомотив. `/gpl/match` по-прежнему пуст. [JSON 308](/tmp/gpl-replay-report.AaLZYb/line-308/endpoints.json) |
| 2391 → 2392 | У Новикова появился `FramePriorities=1` на перекладине, фрейм 632 | В `/gpl/match` появляется `duel:1`. Заполнены `team2MAGName`, `team2MAGApparatus=HBAR` и `team2MAGStatus=not_started`. Оценка, очки и остальные три позиции пусты. [снимок 2391](/tmp/gpl-replay-report.AaLZYb/line-2391/endpoints.json) · [SSE 2391](/tmp/gpl-continuous.ogSovu/line-2391.json) · [снимок 2392](/tmp/gpl-replay-report.AaLZYb/line-2392/endpoints.json) · [SSE 2392](/tmp/gpl-continuous.ogSovu/line-2392.json) |
| 2405 | Алексей Ростов назначен на тот же номер дуэли | Заполняется позиция `team1MAG` со статусом `not_started`. Ростов уже присутствовал в таблицах состава. [JSON 2405](/tmp/gpl-replay-report.AaLZYb/line-2405/endpoints.json) |
| 2433 → 2446 → 2447 | Ирина Комнова назначена на бревно, затем на брусья. На строке 2446 оба слота временно имеют приоритет 1 | В `duel:1` одна позиция `team2WAG`. Пока дублируются два назначения, она показывает `BEAM` из более позднего слота. После снятия назначения с бревна показывает `UBAR`. [JSON 2433](/tmp/gpl-replay-report.AaLZYb/line-2433/endpoints.json) · [JSON 2446](/tmp/gpl-replay-report.AaLZYb/line-2446/endpoints.json) · [JSON 2447](/tmp/gpl-replay-report.AaLZYb/line-2447/endpoints.json) |
| 2480 | На первую дуэль WAG назначена Арина Семухина | В `duel:1` появляется `team1WAGName`, статус `not_started`, оценка и очки пусты. [JSON 2480](/tmp/gpl-replay-report.AaLZYb/line-2480/endpoints.json) |

Поля первой строки `/gpl/match` после назначения Новикова на строке 2392.

```json
{
  "blockId": "duel:1",
  "team2MAGName": "Даниил Новиков",
  "team2MAGApparatus": "HBAR",
  "team2MAGStatus": "not_started",
  "team2MAGScore": "",
  "team2MAGPoints": ""
}
```

Таблицы состава реагируют на карточку, пол и команду. Протокол матча строится по номеру выступления `FramePriorities`, поэтому подтверждённый состав может быть виден задолго до появления первой дуэли.

## Старт, стоп и публикация первой дуэли

Пример ниже — перекладина Даниила Новикова, фрейм 632. Статус и подстатус относятся к его позиции `team2MAG` в `/gpl/match`.

| Строка | Действие в журнале | Статус и подстатус | Оценка и очки |
| ---: | --- | --- | --- |
| 2397 | Подготовка `/ready` | `started`, `1` | Оба поля пусты. [снимок 2397](/tmp/gpl-replay-report.AaLZYb/line-2397/endpoints.json) · [SSE 2397](/tmp/gpl-continuous.ogSovu/line-2397.json) |
| 2399–2400 | Физический старт `/ready` и запись `Started` в таймлайн | `started`, `2` | Оба поля пусты. [снимок 2399](/tmp/gpl-replay-report.AaLZYb/line-2399/endpoints.json) · [SSE 2399](/tmp/gpl-continuous.ogSovu/line-2399.json) · [JSON 2400](/tmp/gpl-replay-report.AaLZYb/line-2400/endpoints.json) |
| 2401 | Физическое завершение `/go` | `finished`, `0` | Оба поля пусты. [снимок 2401](/tmp/gpl-replay-report.AaLZYb/line-2401/endpoints.json) · [SSE 2401](/tmp/gpl-continuous.ogSovu/line-2401.json) |
| 2419 | Судьи ввели оценку. В OVS рассчитан предпросмотр `13.466` | `finished`, `0` | Официальная оценка и очки в GPL ещё пусты. [снимок 2419](/tmp/gpl-replay-report.AaLZYb/line-2419/endpoints.json) · [SSE 2419](/tmp/gpl-continuous.ogSovu/line-2419.json) |
| 2420 | `/finish` публикует оценку | `published`, `0` | `team2MAGScore="13.466"`, `team2MAGPoints=""`. У Ростова пока нет опубликованной оценки. [JSON 2420](/tmp/gpl-replay-report.AaLZYb/line-2420/endpoints.json) |
| 2450 | Опубликована первая оценка Ростова, `13.000` | У обоих MAG `published` | Очки MAG и блока **0:2**. Счёт встречи **0:2**. [снимок 2450](/tmp/gpl-replay-report.AaLZYb/line-2450/endpoints.json) · [SSE 2450](/tmp/gpl-continuous.ogSovu/line-2450.json) |
| 2459 | Оценка Ростова открыта на редактирование | Ростов `editing`, Новиков `published` | Оценка Ростова и очки обоих MAG скрываются. Очки блока пусты, счёт встречи возвращается к **0:0**. [снимок 2459](/tmp/gpl-replay-report.AaLZYb/line-2459/endpoints.json) · [SSE 2459](/tmp/gpl-continuous.ogSovu/line-2459.json) |
| 2471 | Оценка Ростова опубликована повторно, `12.900` | У обоих MAG `published` | Очки MAG и блока **0:3**. Счёт встречи **0:3**. [снимок 2471](/tmp/gpl-replay-report.AaLZYb/line-2471/endpoints.json) · [SSE 2471](/tmp/gpl-continuous.ogSovu/line-2471.json) |
| 2479 | Опубликована оценка Комновой, `13.433` | `team2WAGStatus=published` | Оценка WAG видна, очки WAG пусты. Блок и встреча **0:3**. [снимок 2479](/tmp/gpl-replay-report.AaLZYb/line-2479/endpoints.json) · [SSE 2479](/tmp/gpl-continuous.ogSovu/line-2479.json) |
| 2506 | Опубликована оценка Семухиной, `13.633` | Все четыре позиции `duel:1` опубликованы | WAG **1:0**, MAG **0:3**, блок и встреча **1:3**. [снимок 2506](/tmp/gpl-replay-report.AaLZYb/line-2506/endpoints.json) · [SSE 2506](/tmp/gpl-continuous.ogSovu/line-2506.json) |

На строках 2427 и 2429 у Ростова виден тот же переход от физического исполнения к завершению. [JSON 2427](/tmp/gpl-replay-report.AaLZYb/line-2427/endpoints.json) · [JSON 2429](/tmp/gpl-replay-report.AaLZYb/line-2429/endpoints.json)

На этом этапе `started` покрывает и подготовку, и исполнение. Для графики физического старта полезна пара `Status=started` и `SubState=2`. `finished` означает, что упражнение завершено и оценка ещё не опубликована. В этом журнале переход в `published` произошёл по `/finish` без отдельной команды публикации.

Таблицы состава и протокол по-разному представляют ещё не начисленные очки. Уже на строке 2420 у Новикова в `/gpl`, `/gpl/male` и `/gpl/group/2/male` есть `lastScore="13.466"`, `score_HBAR="13.466"` и `frameTeamPoints="0"` из OVS. В `/gpl/match` `team2MAGPoints` остаётся пустым до публикации соперника. На строках 2450 → 2459 → 2471 поле `frameTeamPoints` в таблицах состава меняется **2 → 0 → 3**, а последнее опубликованное `13.466` сохраняется. До первой публикации `lastScore` и `score_HBAR` пустые, при этом `scoreTotal` уже содержит `"0.000"`.

Поля из двух ответов сразу после первой публикации на строке 2420.

```json
{
  "/gpl/match": {
    "team2MAGStatus": "published",
    "team2MAGScore": "13.466",
    "team2MAGPoints": ""
  },
  "/gpl/group/2/male": {
    "name": "Даниил Новиков",
    "lastScore": "13.466",
    "score_HBAR": "13.466",
    "frameTeamPoints": "0"
  }
}
```

У WAG та же последовательность. На строке 2479 `/gpl/female` показывает у Комновой `lastScore="13.433"`, `score_UBAR="13.433"`, `frameTeamPoints="0"`, пока очки WAG в протоколе пусты. На 2506 у Семухиной появляются `13.633` и одно очко.

## Челлендж

Единственный блок челленджа — `challenge:14:7`. Инициатор — Локомотив, `challengeCallTeamID=1`. Егор Шарамков выступал первым, Всеволод Коротков отвечал за ЦСКА. Обе позиции WAG оставались пустыми.

| Строка | Действие | Что видно в `/gpl/match` |
| ---: | --- | --- |
| 3141 | Шарамков назначен на челлендж | Блок появляется с одной заполненной позицией. Статусы `not_started` и `pending`. Очки блока пустые, счёт встречи **13:14**. [снимок 3141](/tmp/gpl-replay-report.AaLZYb/line-3141/endpoints.json) · [SSE 3141](/tmp/gpl-continuous.ogSovu/line-3141.json) |
| 3143 | Опубликована оценка Елены Чурсиной в обычной дуэли №6 | Общий счёт становится **16:14**. Очки челленджа по-прежнему пусты. [JSON 3143](/tmp/gpl-replay-report.AaLZYb/line-3143/endpoints.json) |
| 3150 → 3152 → 3156 | Старт, завершение и незачёт у Шарамкова | `started/2` → `finished/0` → `failed/0`. Статус челленджа переключается с `pending` на `not_credited`. Очки пока пусты. [снимок 3150](/tmp/gpl-replay-report.AaLZYb/line-3150/endpoints.json) · [SSE 3150](/tmp/gpl-continuous.ogSovu/line-3150.json) · [JSON 3152](/tmp/gpl-replay-report.AaLZYb/line-3152/endpoints.json) · [снимок 3156](/tmp/gpl-replay-report.AaLZYb/line-3156/endpoints.json) · [SSE 3156](/tmp/gpl-continuous.ogSovu/line-3156.json) |
| 3157 | Назначен Коротков | Вторая позиция появляется со статусами `not_started` и `pending`. [снимок 3157](/tmp/gpl-replay-report.AaLZYb/line-3157/endpoints.json) · [SSE 3157](/tmp/gpl-continuous.ogSovu/line-3157.json) |
| 3165 → 3167 → 3171 | Старт, завершение и незачёт у Короткова | В финале обе позиции MAG имеют `failed` и `not_credited`. Обе оценки пустые, очки участников и блока **0:0**, счёт встречи **16:14**. [снимок 3165](/tmp/gpl-replay-report.AaLZYb/line-3165/endpoints.json) · [SSE 3165](/tmp/gpl-continuous.ogSovu/line-3165.json) · [JSON 3167](/tmp/gpl-replay-report.AaLZYb/line-3167/endpoints.json) · [JSON 3171](/tmp/gpl-replay-report.AaLZYb/line-3171/endpoints.json) |

Поля финальной строки челленджа из `/gpl/match` на строке 3171.

```json
{
  "blockId": "challenge:14:7",
  "team1MAGChallengeStatus": "not_credited",
  "team2MAGChallengeStatus": "not_credited",
  "team1BlockPoints": "0",
  "team2BlockPoints": "0",
  "team1MatchPoints": "16",
  "team2MatchPoints": "14"
}
```

`score_CH2` в таблицах состава остался пустым и после обеих попыток. `lastScore` сохранил предыдущие опубликованные оценки **13.900** у Шарамкова и **13.100** у Короткова.

## Расхождение при загрузке финального снимка

В полном реплее поля `lastScore` и `score_PBARS` у Новикова расходятся по хронологии публикации. Перекладина, фрейм 632, получила **13.466** на строке 2420. Позднее на строке 2802 брусья, фрейм 631, получили **13.166**. В начальном снимке после загрузки журнала `/gpl`, `/gpl/male` и `/gpl/group/2/male` возвращают `lastScore="13.466"`. Обе оценки по снарядам верны. У обоих фреймов `Rotation_G=-1`. При равной ротации адаптер выбирает более поздний слот в списке выступления и игнорирует доступный `LastPublishTime_G`. Таким образом, при свежем подключении `lastScore` может показывать более раннее упражнение. [Выбор опубликованного фрейма](extensions/publishedFrames.js)

## Итоговые ответы маршрутов

Все запросы выполнены с `?stage=5`. Число заглушек проверено отдельно. Все шесть отфильтрованных маршрутов в каждом префиксе содержат те же строки выступлений, что и соответствующая выборка из `/gpl`. Всего выполнено 210 таких сравнений. [JSON публичного OVS через адаптер](/tmp/gpl-replay-report.AaLZYb/live-baseline/endpoints.json) · [JSON полного локального реплея](/tmp/gpl-replay-report.AaLZYb/local-full/endpoints.json)

| Маршрут | Строки выступлений | Заглушки |
| --- | ---: | ---: |
| `/gpl` | 24 | 4 |
| `/gpl/male` | 12 | 2 |
| `/gpl/female` | 12 | 2 |
| `/gpl/group/1/male` | 5 | 1 |
| `/gpl/group/1/female` | 6 | 1 |
| `/gpl/group/2/male` | 7 | 1 |
| `/gpl/group/2/female` | 6 | 1 |
| `/gpl/match` | 7 блоков | 0 |

## Метод и границы проверки

- Использованы оригинальные `event.j3` и конфиг события `561d79ed-7259-463d-74f7-f1159029f003`. SHA-256 журнала на 3 171 запись — `39fe4f1e3a49c847c468b57c4efd4f215ce26e240276bc07bb866d37ba144308`. Для каждой точки копировались первые N записей без изменения. В логах J3 проверил `Loaded N events`.
- Полная локальная копия работает на `9027`. Для префиксов использовался отдельный OVS на `9028` и новый экземпляр адаптера для каждого снимка. Адаптер получал начальную модель по SSE, после чего снимались `/data` и восемь маршрутов GPL. Так проверены состояния после загрузки журнала. Проверка одной непрерывной SSE-сессии описана ниже.
- `/api/event`, CSS, JavaScript и русская локализация интерфейса AG локально вернули HTTP 200. Рендеринг и консоль браузера в эту проверку не входили.
- Ссылки на JSON стоят рядом с контрольными событиями. В снимках отдельных загрузок восемь маршрутов находятся на верхнем уровне. В файлах непрерывной сессии ответы находятся в `endpoints`, а состояние `/data` — в `model`. Файлы хранятся во временных локальных каталогах. [Скрипт загрузки префиксов](/private/tmp/j3-gpl-replay.qaoQ5D/replay-prefixes.py) · [HTTP-снимки и скрипт опроса](/tmp/gpl-replay-report.AaLZYb) · [Журналы J3 по префиксам](/private/tmp/j3-gpl-replay.qaoQ5D/prefix-logs)

Команда запуска полной копии OVS в изолированном каталоге J3

```bash
GOCACHE=/private/tmp/j3-go-build-cache ./node_modules/.bin/grunt testenv:AG --same --date=2026-11-07 --port=9027 --livereloadPort=35737
```

Команда запуска адаптера из текущего worktree

```bash
OVS_URL=http://127.0.0.1:9027 PORT=3331 PUBLIC_URL=http://127.0.0.1:3331 \
  node --env-file=.env.example index.js
```


## Дополнительная проверка в одной SSE-сессии

Запустил отдельный OVS на порту 9028 с первыми 2391 строками журнала и подключил к нему один экземпляр адаптера на порту 3332. Затем передал оставшиеся **780 операций** в исходном порядке через штатный HTTP API OVS. Утилита OVS Replay перезапускает сервер при переходе к другой строке, поэтому для этой проверки использован HTTP-реплей. Во временном конфиге продлил окно редактирования, сохранив UUID, журнал и правила подсчёта. В логе адаптера одна запись о подключении, одна начальная загрузка и ни одного переподключения.

| Строка | Состояние публикаций Новикова | `lastScore` |
| ---: | --- | --- |
| 2420 | Опубликована перекладина, фрейм 632 | `"13.466"`. [JSON 2420](/tmp/gpl-continuous.ogSovu/line-2420.json) |
| 2801 | Оценка брусьев ещё не опубликована | `"13.466"`. [JSON 2801](/tmp/gpl-continuous.ogSovu/line-2801.json) |
| 2802 | Опубликованы брусья, фрейм 631 | `"13.166"`. [JSON 2802](/tmp/gpl-continuous.ogSovu/line-2802.json) |
| 3171 | Конец матча. Обе оценки по снарядам сохранены | `"13.166"`. [JSON 3171](/tmp/gpl-continuous.ogSovu/line-3171.json) |

Поля строки Новикова в `/gpl` непосредственно до и после публикации брусьев.

```json
{
  "2801": {
    "lastScore": "13.466",
    "score_HBAR": "13.466",
    "score_PBARS": "",
    "frameTeamPoints": "3"
  },
  "2802": {
    "lastScore": "13.166",
    "score_HBAR": "13.466",
    "score_PBARS": "13.166",
    "frameTeamPoints": "3"
  }
}
```

Пара `lastScore` и `frameTeamPoints` совпала с оценкой и очками фрейма с самым поздним `LastPublishTime_G` во всех **480 строках спортсменов на 20 контрольных точках**. В финале отдельно сверил все 24 пары со временем публикации в оригинальном журнале. Все восемь маршрутов на 18 общих контрольных точках совпали с первым реплеем после исключения зависящих от окружения URL изображений и двух полей последней публикации. Финальный `/gpl/match` совпал целиком, включая итог **16:14**.

Финальный начальный снимок выбирал более раннюю оценку у четырёх спортсменов. В непрерывной сессии Новиков получил `13.166`, Кирилл Прокопьев — `13.466`, Алексей Ростов — `12.966`, Мария Третьякова — `12.500`. У последних трёх изменились и очки соответствующего фрейма. Расхождение при загрузке начального снимка остаётся воспроизводимым. [Лог одной SSE-сессии](/tmp/gpl-continuous.ogSovu/adapter.log) · [Скрипт и снимки прогона](/tmp/gpl-continuous.ogSovu)
