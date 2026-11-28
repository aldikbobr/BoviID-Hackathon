# Инструкция для напарников

## 1. Принять приглашение (один раз)
Откройте https://github.com/aldikbobr/BoviID-Hackathon/invitations и нажмите **Accept invitation**.

## 2. Установить программы (один раз)
- Git: https://git-scm.com/downloads
- Node.js (версия LTS): https://nodejs.org
- GitHub CLI: https://cli.github.com
- Claude Code (приложение Claude, вкладка Code)

Потом в терминале (PowerShell) войти в свой GitHub:

```powershell
gh auth login
```

```powershell
gh auth setup-git
```

## 3. Скачать проект (один раз)

```powershell
gh repo clone aldikbobr/BoviID-Hackathon "$HOME\Desktop\BoviID-Hackathon"
```

После скачивания один раз: `cd "$HOMEDesktopBoviID-Hackathon"`, затем `npm install`. Запуск сайта: `npm run dev`.
Логин и пароль для входа выдаёт капитан.

## 4. Открыть в Claude
Вкладка Code → выбрать папку `BoviID-Hackathon` на рабочем столе. Файл `CLAUDE.md` Claude прочитает сам.

## 5. Первое сообщение Claude (скопируйте и впишите своё)
```
Меня зовут ___. Моя зона: ___ (база и импорт / паспорт / стадо и тексты).
Прочитай CLAUDE.md и docs/PLAN.md, подтяни последние изменения и скажи простыми словами, что уже сделано и что делать мне.
```

## 6. Каждый раз
- Начали: «подтяни изменения и расскажи, что нового».
- Закончили кусок: «проверь и залей изменения».

## Уведомления о правках
После каждой заливки GitHub пишет комментарий в задачу «Лента изменений» и отмечает всех участников. Уведомление приходит на почту и в приложение GitHub Mobile.
Проверьте: https://github.com/settings/notifications — у пункта «Participating, @mentions» включён Email. Первое письмо поищите и в «Спаме».

## Важно
- Excel-файл заказчика берите из Telegram-чата хакатона, в репозиторий не кладите (папка `data/`).
- Пароли и ключи не пишите в код и не присылайте в Claude. Капитан передаст нужное лично.
