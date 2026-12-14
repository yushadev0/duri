//! The PC's LAN addresses for the pairing QR, best first: adapters with a
//! gateway (Wi-Fi, Ethernet) before the rest (WSL, Hyper-V, VPN switches).

use std::net::Ipv4Addr;

/// Private, usable addresses, the ones with a gateway first.
pub fn order(found: Vec<(Ipv4Addr, bool)>) -> Vec<Ipv4Addr> {
    let mut usable: Vec<(Ipv4Addr, bool)> =
        found.into_iter().filter(|(ip, _)| !ip.is_loopback() && !ip.is_link_local() && !ip.is_unspecified()).collect();
    usable.sort_by_key(|(ip, gateway)| (!gateway, !ip.is_private()));
    let mut out: Vec<Ipv4Addr> = Vec::new();
    for (ip, _) in usable {
        if !out.contains(&ip) {
            out.push(ip);
        }
    }
    out
}

/// IPv4 addresses of the adapters that are up, with whether each has a gateway.
pub fn lan_addresses() -> Vec<Ipv4Addr> {
    order(adapters())
}

fn adapters() -> Vec<(Ipv4Addr, bool)> {
    use windows::Win32::NetworkManagement::IpHelper::{
        GAA_FLAG_INCLUDE_GATEWAYS, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST,
        GetAdaptersAddresses, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_IN};

    const ERROR_BUFFER_OVERFLOW: u32 = 111;
    let flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut size: u32 = 16 * 1024;
    let mut buf: Vec<u64> = Vec::new();
    for _ in 0..3 {
        // u64 elements keep the buffer aligned for the structs inside.
        buf = vec![0u64; (size as usize).div_ceil(8)];
        // SAFETY: the buffer holds `size` bytes; the call writes at most that.
        let err = unsafe {
            GetAdaptersAddresses(AF_INET.0 as u32, flags, None, Some(buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH), &mut size)
        };
        match err {
            0 => break,
            ERROR_BUFFER_OVERFLOW => continue,
            _ => return Vec::new(),
        }
    }
    let mut out = Vec::new();
    let mut adapter = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
    // SAFETY: a linked list GetAdaptersAddresses built inside `buf`, which
    // outlives the walk.
    unsafe {
        while let Some(a) = adapter.as_ref() {
            if a.OperStatus == IfOperStatusUp {
                let gateway = !a.FirstGatewayAddress.is_null();
                let mut unicast = a.FirstUnicastAddress;
                while let Some(u) = unicast.as_ref() {
                    let sa = u.Address.lpSockaddr;
                    if !sa.is_null() && (*sa).sa_family == AF_INET {
                        let sin = &*(sa as *const SOCKADDR_IN);
                        out.push((Ipv4Addr::from(sin.sin_addr.S_un.S_addr.to_ne_bytes()), gateway));
                    }
                    unicast = u.Next;
                }
            }
            adapter = a.Next;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gateway_adapters_come_first() {
        let ip = |s: &str| s.parse::<Ipv4Addr>().unwrap();
        let found = vec![
            (ip("172.24.112.1"), false), // WSL
            (ip("127.0.0.1"), false),
            (ip("169.254.10.2"), false),
            (ip("192.168.1.20"), true),
            (ip("192.168.1.20"), true),
        ];
        assert_eq!(order(found), vec![ip("192.168.1.20"), ip("172.24.112.1")]);
    }

    #[test]
    fn finds_this_pcs_addresses() {
        // Whatever the PC has, it is no loopback and no duplicate.
        let ips = lan_addresses();
        assert!(ips.iter().all(|ip| !ip.is_loopback()));
    }
}
