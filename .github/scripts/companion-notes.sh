#!/usr/bin/env bash
# Prints the GitHub release text of a desktop-app version, taken from its
# section in desktop/companion/CHANGELOG.md ("## X.Y.Z" + "_TT.MM.JJJJ_").
# Used by companion.yml (new releases) and companion-notes.yml (keeps the
# texts of all existing releases in step with the changelog).
# Usage: companion-notes.sh 1.3.4
set -euo pipefail
version="$1"
file="desktop/companion/CHANGELOG.md"

# The version's section without its date line; wrapped lines joined
# (GitHub shows every newline as a line break).
section=$(awk -v v="## $version" '$0==v{on=1;next} /^## /{on=0} on' "$file" | tr -d '\r' | grep -v -e '^_[0-9.]*_$' -e '^$' | awk 'NR>1 && /^  +/{sub(/^ +/," ");printf "%s",$0;next} {if(NR>1)print "";printf "%s",$0} END{print ""}' || true)
date=$(awk -v v="## $version" '$0==v{on=1;next} /^## /{on=0} on && /^_[0-9.]*_/{gsub(/_/,"");print;exit}' "$file" | tr -d '\r')

if [ -n "$(echo "$section" | tr -d '[:space:]')" ]; then
  echo "### Neu in der Desktop-App $version${date:+ ($date)}"
  echo "$section"
  echo
fi
echo 'Installer: «Study Hub_…_x64-setup.exe» herunterladen und öffnen. Schon installiert (ab 1.3.0)? Einstellungen → Updates → Jetzt aktualisieren. Download-Seite: https://em-vs-study-hub.vercel.app/#/desktop'
