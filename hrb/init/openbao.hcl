storage "file" {
  path = "/openbao/file"
}
listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = 1
}
ui = true
disable_mlock = true
default_lease_ttl = "168h"
max_lease_ttl     = "720h"
api_addr = "http://openbao:8200"
