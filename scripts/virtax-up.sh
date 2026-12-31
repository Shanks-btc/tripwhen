#!/usr/bin/env bash
# Puts a one-server virtax on this host. Disposable hosts only: it changes ssh, the firewall and system services.
# Follows https://docs.virtax.dev/setup/one-server; raj921/virtax-ci-test showed that it works on GitHub's runners.
set -euo pipefail
version=${VIRTAX_VERSION:-0.1.29} releases=https://storage.googleapis.com/virtax-releases
uname -r; ls -l /dev/kvm
read -r card addr < <(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<NF;i++){if($i=="dev")d=$(i+1);if($i=="src")s=$(i+1)}} END{print d,s}')
install -d -m 700 ~/.ssh; [ -f ~/.ssh/id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -f ~/.ssh/id_ed25519
cat ~/.ssh/id_ed25519.pub >> ~/.ssh/authorized_keys; chmod 600 ~/.ssh/authorized_keys; chmod go-w ~
sudo systemctl start ssh; ssh-keyscan -H "$addr" >> ~/.ssh/known_hosts 2>/dev/null
sudo sysctl -qw net.ipv4.conf.all.rp_filter=2
sudo iptables -I FORWARD -s 10.64.0.0/10 -j ACCEPT; sudo iptables -I FORWARD -d 10.64.0.0/10 -j ACCEPT
for f in SHA256SUMS virtax-install-linux-x86_64; do curl -fsSLO --retry 3 "$releases/releases/$version/$f"; done
grep ' virtax-install-linux-x86_64$' SHA256SUMS | sha256sum -c; chmod +x virtax-install-linux-x86_64
[ -f cluster.toml ] || ./virtax-install-linux-x86_64 init --example single-node
sed -i -E -e "s/^version = .*/version = \"$version\"/" -e "s/^ssh = .*/ssh = \"$USER@$addr\"/" -e "s/^outside = .*/outside = \"$card\"/" -e "/^#/! s/192\.0\.2\.10/$addr/g" cluster.toml
./virtax-install-linux-x86_64 up cluster.toml
key=$(cat .virtax-state/api-key)
if [ -n "${GITHUB_ENV:-}" ]; then echo "::add-mask::$key"; printf 'VIRTAX_API=%s\nVIRTAX_API_KEY=%s\n' "$addr" "$key" >> "$GITHUB_ENV"
else echo "Now run: export VIRTAX_API=$addr VIRTAX_API_KEY=\$(cat .virtax-state/api-key)"; fi
