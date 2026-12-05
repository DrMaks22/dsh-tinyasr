# Запись в каталог awesome-dsh-plugin

Готовый к копированию материал для PR в
<https://github.com/awesome-dsh-plugin/awesome-dsh-plugin>. Актуальный формат — **один YAML-файл**
в `data/plugins/`, README каталога генерируется автоматически и вручную не редактируется (см.
`contributing.md` каталога).

## 1. Файл для PR

Путь: `data/plugins/DrMaks22__dsh-tinyasr.yml`

```yaml
url: https://github.com/DrMaks22/dsh-tinyasr
name: DrMaks22/dsh-tinyasr
category: voice
description:
  en: Offline Russian, English and Ukrainian dictation for the DeepSeek Harness Web GUI through the local tinyasr recognizer, with optional DeepSeek text cleanup.
icon: https://raw.githubusercontent.com/DrMaks22/dsh-tinyasr/main/icon.png
```

Пояснения:

- `category: voice` — раздел «Voice & Audio»; плагин добавляет локальный speech-to-text провайдер.
- `icon` — растровый PNG 256×256, лежит в корне репозитория; SVG каталог не принимает. Поле
  необязательное, но без него витрина возьмёт аватар владельца.
- `description.en` — одна строка, заканчивается точкой, без маркетинговых слов. Двоеточия с
  пробелом в тексте нет; если появится — значение нужно взять в кавычки.
- `description.zh` не указан: поле необязательное, перевод добавит мейнтейнер.
- `tarball` не нужен: пакет публикуется в npm, prebuilt-установка не требует разрешения
  build-скриптов.
- В файле нет комментариев: всё, что написано, становится данными.

В PR — только этот один файл, без правок чужих записей и без изменений сгенерированных README.
Лимит PR — 3 записи; у нас одна.

## 2. Как будет выглядеть строка в README каталога

Генератор соберёт из YAML такую строку (проверять её вручную не нужно, она генерируется):

```markdown
- [DrMaks22/dsh-tinyasr](https://github.com/DrMaks22/dsh-tinyasr) - Offline Russian, English and Ukrainian dictation for the DeepSeek Harness Web GUI through the local tinyasr recognizer, with optional DeepSeek text cleanup.
```

Страница плагина на сайте каталога появится как
`https://awesome-dsh-plugin.com/p/DrMaks22/dsh-tinyasr/`; dshmarket подхватит запись из
`https://awesome-dsh-plugin.com/plugins.json` автоматически, обычно в течение суток.

## 3. Описание одним абзацем

**Русский.** dsh-tinyasr добавляет в DeepSeek Harness офлайн-диктовку: кнопка микрофона в поле
ввода распознаёт готовую запись локальным движком tinyasr (модель en/ru/uk) прямо на Mac, без
облака и без скачивания моделей, а необязательная правка моделью DeepSeek исправляет орфографию,
пунктуацию, числа и написание терминов. Плагин регистрирует провайдер `tinyasr-local`, даёт
карточку настроек с выбором языка (`auto`, `auto-uk`, `ru`, `en`, `uk`), модели правки и
редактируемым глоссарием, ведёт телеметрию без текста (тайминги, язык, размеры) и поддерживает
локальный корпус точности для замера WER.

**English.** dsh-tinyasr brings offline dictation to DeepSeek Harness: the composer microphone
button transcribes a finished recording with the local tinyasr engine (en/ru/uk model) on the
Mac, with no network and no model downloads, while an optional DeepSeek cleanup pass fixes
spelling, punctuation, numbers and term spelling. The plugin registers the `tinyasr-local`
provider, ships a settings card for the recognition language (`auto`, `auto-uk`, `ru`, `en`, `uk`),
the cleanup model and an editable glossary, and writes text-free telemetry (timings, language,
sizes) plus an optional local accuracy corpus for WER measurements.

## 4. Почему стоит поставить (3 пункта)

- **Приватность по умолчанию.** Распознавание идёт локально, аудио не покидает машину; текст
  уходит модели только если вы включили правку, а телеметрия не содержит расшифровок.
- **Русский в приоритете.** Стратегия `ru-first` не даёт многоязычному проходу утащить русскую
  запись в английский: на тестовом корпусе из 20 фраз (ru/en) WER 1,7 %, распознавание
  ~100–900 мс, правка ~1–3 с.
- **Термины и рабочий процесс.** Глоссарий «как слышно → как надо» и выбор любой подключённой
  модели для правки убирают ручные исправления; при ошибке правки остаётся исходная расшифровка,
  так что диктовка не теряется.
