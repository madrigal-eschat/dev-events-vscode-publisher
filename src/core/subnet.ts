// IPv4 CIDR matching without node:net, so the web extension host can use it.

const OCTET = /^(0|[1-9]\d{0,2})$/

export function parseIpv4(value: string): number | undefined {
  const parts = value.split('.')
  if (parts.length !== 4) {
    return undefined
  }
  let result = 0
  for (const part of parts) {
    if (!OCTET.test(part)) {
      return undefined
    }
    const octet = Number(part)
    if (octet > 255) {
      return undefined
    }
    result = result * 256 + octet
  }
  return result
}

type Subnet = { network: number; prefixLength: number }

function parseSubnet(value: string): Subnet | undefined {
  const parts = value.split('/')
  if (parts.length !== 2 || !/^\d{1,2}$/.test(parts[1] as string)) {
    return undefined
  }
  const network = parseIpv4(parts[0] as string)
  const prefixLength = Number(parts[1])
  if (network === undefined || prefixLength > 32) {
    return undefined
  }
  return { network, prefixLength }
}

export function isValidSubnet(value: string): boolean {
  return value === '' || parseSubnet(value) !== undefined
}

function blockOf(address: number, prefixLength: number): number {
  // Integer division keeps this exact for /0 to /32 without 32-bit shifts.
  return Math.floor(address / 2 ** (32 - prefixLength))
}

// A blank subnet permits publishing. With a subnet set, unknown local
// addresses (the web extension host) fail closed.
export function isInHomeSubnet(addresses: readonly string[] | undefined, subnet: string): boolean {
  if (subnet === '') {
    return true
  }
  const parsed = parseSubnet(subnet)
  if (parsed === undefined) {
    throw new TypeError('Invalid home subnet')
  }
  if (addresses === undefined) {
    return false
  }
  const network = blockOf(parsed.network, parsed.prefixLength)
  return addresses.some((address) => {
    const value = parseIpv4(address)
    return value !== undefined && blockOf(value, parsed.prefixLength) === network
  })
}
